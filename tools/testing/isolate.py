"""Run project tests on a noninteractive Windows station, never on WinSta0."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import uuid

if sys.platform != "win32":
    sys.exit("拒绝执行：此测试入口需要 Windows 非交互窗口站。")

import psutil
import msvcrt
import win32api as api
import win32con as con
import win32event as event
import win32job as job
import win32process as process
import win32service as gui

ROOT = Path(__file__).resolve().parents[2]
PREFIX = "YunQueTest_"
UI_LIMITS = (job.JOB_OBJECT_UILIMIT_DESKTOP | job.JOB_OBJECT_UILIMIT_HANDLES |
             job.JOB_OBJECT_UILIMIT_READCLIPBOARD | job.JOB_OBJECT_UILIMIT_WRITECLIPBOARD |
             job.JOB_OBJECT_UILIMIT_EXITWINDOWS | job.JOB_OBJECT_UILIMIT_DISPLAYSETTINGS |
             job.JOB_OBJECT_UILIMIT_SYSTEMPARAMETERS)


def name(handle):
    return gui.GetUserObjectInformation(handle, con.UOI_NAME)


def check_station(station):
    flags = gui.GetUserObjectInformation(station, con.UOI_FLAGS)["Flags"]
    if flags & con.WSF_VISIBLE or name(station).lower() == "winsta0":
        raise RuntimeError("检测到交互窗口站，禁止运行测试。请使用 npm test")


def verify(pids):
    # The probe inherits the caller's station. Also verify the actual Node and
    # Chromium processes using kernel job membership and their main desktop.
    check_station(gui.GetProcessWindowStation())
    desktop = name(gui.GetThreadDesktop(api.GetCurrentThreadId()))
    if not desktop.startswith(PREFIX):
        raise RuntimeError("没有专用测试桌面")
    group = job.OpenJobObject(job.JOB_OBJECT_QUERY, False, desktop)
    ui = job.QueryInformationJobObject(group, job.JobObjectBasicUIRestrictions)
    if ui["UIRestrictionsClass"] & UI_LIMITS != UI_LIMITS:
        raise RuntimeError("测试作业未限制桌面访问")
    for pid in {os.getppid(), *map(int, pids)}:
        proc = api.OpenProcess(con.PROCESS_QUERY_INFORMATION, False, pid)
        if not job.IsProcessInJob(proc, group):
            raise RuntimeError(f"进程 {pid} 不属于隔离作业")
        tid = psutil.Process(pid).threads()[0].id
        if name(gui.GetThreadDesktop(tid)) != desktop:
            raise RuntimeError(f"进程 {pid} 未连接到测试桌面")


def run(args):
    node = shutil.which("node.exe")
    if not node:
        raise RuntimeError("未找到 Node.js")
    if args:
        entry = (ROOT / args[0]).resolve(strict=True)
        if not entry.is_relative_to(ROOT) or entry.suffix not in (".js", ".mjs", ".cjs"):
            raise ValueError("请指定项目内的测试脚本")
        args = [str(entry), *args[1:]]
    else:
        args = ["--test", "tests/*.test.js"]
    command = [node, "--import", "./tools/testing/guard.js", *args]
    desktop = PREFIX + uuid.uuid4().hex
    group = job.CreateJobObject(None, desktop)
    limits = job.QueryInformationJobObject(group, job.JobObjectExtendedLimitInformation)
    limits["BasicLimitInformation"]["LimitFlags"] = job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    job.SetInformationJobObject(group, job.JobObjectExtendedLimitInformation, limits)
    job.SetInformationJobObject(group, job.JobObjectBasicUIRestrictions,
                                {"UIRestrictionsClass": UI_LIMITS})

    original = gui.GetProcessWindowStation()
    station = gui.CreateWindowStation(None, 0, con.MAXIMUM_ALLOWED, None)
    check_station(station)
    station.SetProcessWindowStation()
    try:
        desk = gui.CreateDesktop(desktop, 0, con.MAXIMUM_ALLOWED, None)
        startup = process.STARTUPINFO()
        startup.lpDesktop = name(station) + "\\" + name(desk)
        startup.dwFlags = con.STARTF_USESTDHANDLES
        null = open(os.devnull, "rb")
        startup.hStdInput = msvcrt.get_osfhandle(null.fileno())
        startup.hStdOutput = msvcrt.get_osfhandle(sys.stdout.fileno())
        startup.hStdError = msvcrt.get_osfhandle(sys.stderr.fileno())
        for handle in (startup.hStdInput, startup.hStdOutput, startup.hStdError):
            os.set_handle_inheritable(handle, True)
        env = os.environ.copy()
        env.pop("NODE_OPTIONS", None)
        env.pop("NODE_PATH", None)
        proc, thread, pid, _ = process.CreateProcess(
            node, subprocess.list2cmdline(command), None, None, True,
            con.CREATE_SUSPENDED | con.CREATE_NO_WINDOW, env, str(ROOT), startup)
        try:
            # Do not let even the first JS instruction run before confinement.
            job.AssignProcessToJobObject(group, proc)
            process.ResumeThread(thread)
        except BaseException:
            process.TerminateProcess(proc, 1)
            raise
        print(f"[隔离] {startup.lpDesktop}  Node {pid}", flush=True)
        event.WaitForSingleObject(proc, event.INFINITE)
        return process.GetExitCodeProcess(proc)
    finally:
        group.Close()
        original.SetProcessWindowStation()


if __name__ == "__main__":
    try:
        if sys.argv[1:2] == ["--verify"]:
            verify(sys.argv[2:])
            print(f"YunQueTest:{os.getppid()}")
        else:
            sys.exit(run(sys.argv[1:]))
    except Exception as error:
        sys.exit(f"测试已拒绝运行：{error}")
