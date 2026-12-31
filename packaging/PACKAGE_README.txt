sc-remote 便携试用包
====================

本项目为非官方独立项目，未获 Roberts Space Industries 或 Cloud Imperium Games 背书或支持。
请只在你自己信任的私人网络中使用，不要把面板或管理入口暴露到公网。

首次使用
--------
1. 把整个文件夹解压到任意可写目录（不要放在 Program Files 等只读目录）。
2. 把同目录的 .env.example 复制为 .env，填入你的游戏遥测口令：
   SC_REMOTE_GAME_PASSPHRASE=你的口令
3. 双击 check.bat 查看启动前预检；通过后双击 start.bat 启动服务端。
4. 在游戏机浏览器打开本机管理入口 http://127.0.0.1:8766
   - 点击「开启局域网访问」与「打开两分钟配对窗口」；
   - 在手机 / 平板 / 另一台电脑打开日志里给出的面板地址，发起配对；
   - 在管理入口核对六位核对码并选择权限；
   - 浏览器进入面板后按需切换预设、调整缩放与主题。
5. 关闭时在服务端窗口按 Ctrl+C，或直接关闭窗口。

说明
----
- 服务端必须与 Star Citizen 运行在同一台 Windows 电脑上；游戏 gRPC 只连接本机回环地址。
- 配置读取 exe 同目录的 .env；用户色卡放同目录 themes\user\，录制文件相对路径也相对本目录。
- 面板默认只监听回环，在管理入口开启局域网访问后才对本机局域网可达；Windows 防火墙
  首次可能弹窗询问，请只允许专用网络。
- 完整使用说明见 USAGE.md；许可与声明见 licenses\ 目录。
- 同目录 agent-knowledge-base\ 是给通用 Agent 读取的离线预设知识库与随包校验器
  （入口 agent-knowledge-base\AGENTS.md），只校验/生成预设 JSON，不触发游戏动作；
  独立分发包为 sc-remote-agent-kit-<版本>-win-x64.zip。
- 本包为未签名程序，Windows SmartScreen 可能提示；内部试用选择“仍要运行”即可。
