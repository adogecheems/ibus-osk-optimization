# IBus OSK Optimization

A GNOME Shell 51 extension for the on-screen keyboard with IBus. Tested on GNOME Shell 51.1 under Wayland.

- Displays Pinyin composition next to the candidate list and adds candidate paging.
- Adds a fixed Chinese/English toggle for IBus Rime above the right edge of the keyboard keys.
- Suppresses automatic capitalization on the on-screen keyboard. Manual Shift and Caps Lock remain available.

## Install

Download the extension ZIP from [Releases](https://github.com/adogecheems/ibus-osk-optimization/releases/latest) and install it with GNOME Extensions or run:

```sh
gnome-extensions install ibus-osk-optimization-v9.1.shell-extension.zip
```

If you previously installed the local build, disable `ibus-osk-optimization@local` before enabling the published build. On Wayland, log out and back in to load the new extension, then enable **IBus OSK Optimization** in the Extensions app or run:

```sh
gnome-extensions enable ibus-osk-optimization@gnome.mmoe.work
```

Enable **Screen Keyboard** under **Settings → Accessibility → Typing** if you want the on-screen keyboard available without a touchscreen. The Chinese/English toggle requires an IBus Rime input source.

## Build from source

Run `make pack` from the repository root. It creates and checks `ibus-osk-optimization@gnome.mmoe.work.shell-extension.zip` using `gnome-extensions` and `unzip`.

## 中文

此扩展适用于 GNOME Shell 51。屏幕键盘上方会显示拼音、候选词和翻页按钮。使用 IBus Rime（中州韵）时，点击键区右上角的「中／英」即可切换。键盘默认小写，可用 Shift 手动输入大写。

从 Releases 下载 ZIP 并安装。曾安装本地版的用户请先禁用 `ibus-osk-optimization@local`，再启用公开版。Wayland 会话下，安装后需要注销并重新登录。

从源码构建时，在仓库根目录运行 `make pack` 即可生成并检查完整安装包。

## License

[GPL-2.0-or-later](LICENSE).
