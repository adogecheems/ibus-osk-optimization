.PHONY: pack

pack:
	gnome-extensions pack --force --extra-source=candidateBar.js --extra-source=keyboardBlur.js --extra-source=LICENSE .
	unzip -tq ibus-osk-optimization@gnome.mmoe.work.shell-extension.zip extension.js candidateBar.js keyboardBlur.js stylesheet.css metadata.json LICENSE
