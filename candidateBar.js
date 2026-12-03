/* SPDX-License-Identifier: GPL-2.0-or-later */

import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

// Include CJK fallback fonts when measuring, even before the first candidate.
const SAMPLE = '国Mあ한';

function localY(actor, ancestor) {
    let y = 0;
    for (let current = actor; current && current !== ancestor;
        current = current.get_parent())
        y += current.y;
    return y;
}

function textInk(text, composition = false) {
    let layout = text.get_layout();
    // Rime's below-baseline caret must not move the Pinyin letters upward.
    if (composition && text.text.includes('‸')) {
        layout = layout.copy();
        layout.set_text(text.text.replaceAll('‸', ''), -1);
    }
    return layout.get_pixel_extents()[0];
}

// Clutter measures glyph ink at the monitor's raster scale.
function alignText(text, bar, height, composition = false) {
    const ink = textInk(text, composition);
    if (ink.height <= 0)
        return;
    const scale = text.get_resource_scale();
    const center = (ink.y + ink.height / 2) / scale;
    const shift = height / 2 - localY(text, bar) - center;
    text.translation_y = Math.round(shift * scale) / scale;
}

function barBounds(start, keyWidth, scale, count, [minimum, natural], [pagerMin, pagerNatural]) {
    const pagerWidth = Math.min(keyWidth,
        Math.max(pagerMin, Math.min(pagerNatural, keyWidth * 0.35)));
    // Align the mode button above the rightmost keys, even when the
    // keyboard grid is narrower than the bar.
    const pagerRight = start + keyWidth;
    const pagerLeft = pagerRight - pagerWidth;
    const gutter = Math.max(pagerWidth, Math.min(keyWidth * 0.25,
        Math.max(120 * scale, pagerWidth + 8 * scale)));
    const centeredWidth = Math.max(0, keyWidth - 2 * gutter);
    const candidateSpace = keyWidth - pagerWidth;
    const touchWidth = Math.min(count * 38 * scale, candidateSpace - 48 * scale);
    const rowWidth = Math.min(natural, candidateSpace, Math.max(centeredWidth, minimum, touchWidth));
    const centeredLeft = Math.round(start + (keyWidth - rowWidth) / 2);
    const left = Math.max(start, Math.min(centeredLeft, pagerLeft - rowWidth));
    return {preeditEnd: Math.min(start + gutter, left), left, rowWidth, pagerLeft, pagerRight};
}

// Allocate the aspect-constrained keys first so the candidate bar can use
// their current bounds in the same layout pass.
const KeyboardContent = GObject.registerClass(class IbusOskKeyboardContent extends St.Widget {
    _init(bar, keys) {
        super._init({x_expand: true, y_expand: true});
        this._bar = bar;
        this._keys = keys;
    }

    vfunc_get_preferred_width(forHeight) {
        const [barHeight] = this._bar.get_preferred_height(-1);
        return this._keys.get_preferred_width(forHeight < 0 ? -1 : Math.max(0, forHeight - barHeight));
    }

    vfunc_get_preferred_height(forWidth) {
        const [barHeight] = this._bar.get_preferred_height(forWidth);
        const [keyMin, keyNatural] = this._keys.get_preferred_height(forWidth);
        return [barHeight + keyMin, barHeight + keyNatural];
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const width = box.get_width();
        const height = box.get_height();
        const [barHeight] = this._bar.get_preferred_height(width);
        const split = Math.min(height, barHeight);
        this._keys.allocate(new Clutter.ActorBox({x1: 0, y1: split, x2: width, y2: height}));
        this._bar.allocate(new Clutter.ActorBox({x1: 0, y1: 0, x2: width, y2: split}));
    }
});

export const CandidateBar = GObject.registerClass(class IbusOskOptimizationCandidateBar extends St.Widget {
    _init(keyboard, changePage, toggleMode, queueRefresh) {
        super._init({x_expand: true});
        const row = keyboard._suggestions;
        this._keyboard = keyboard;
        this._originalCandidates = new WeakMap();
        const preedit = new St.BoxLayout({
            style_class: 'word-suggestions ibus-osk-preedit',
            x_expand: false,
            reactive: false,
            clip_to_allocation: true,
        });
        const label = new St.Label({
            text: '',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        label.clutter_text.set_single_line_mode(true);
        label.clutter_text.set_ellipsize(Pango.EllipsizeMode.MIDDLE);
        preedit.add_child(label);
        const pager = new St.BoxLayout({
            style_class: 'word-suggestions ibus-osk-controls',
        });
        const makePageButton = (icon, name, direction) => {
            const button = new St.Button({
                style_class: 'ibus-osk-page',
                child: new St.Icon({icon_name: icon, style_class: 'ibus-osk-arrow'}),
                accessible_name: name,
                can_focus: false,
                reactive: false,
                y_align: Clutter.ActorAlign.CENTER,
            });
            button.connect('clicked', () => changePage(direction));
            pager.add_child(button);
            return button;
        };
        const previousButton = makePageButton('go-previous-symbolic', '上一页候选词', -1);
        const nextButton = makePageButton('go-next-symbolic', '下一页候选词', 1);
        const modeButton = new St.Button({
            style_class: 'ibus-osk-mode',
            x_expand: true,
            x_align: Clutter.ActorAlign.END,
            label: '中/英',
            can_focus: false,
            y_align: Clutter.ActorAlign.CENTER,
        });
        modeButton.connect('clicked', toggleMode);
        pager.add_child(modeButton);

        Object.assign(this, {row, preedit, label, pager, modeButton, previousButton, nextButton});
        this._originalRow = {expand: row.x_expand, clip: row.clip_to_allocation,
            hadClass: row.has_style_class_name('ibus-osk-candidates')};
        this.add_child(preedit);
        this.add_child(pager);
        this._heightProbe = new St.BoxLayout({
            style_class: `${row.style_class} ibus-osk-candidates`,
            visible: false,
        });
        this._heightProbe.add_child(new St.Button({label: SAMPLE}));
        this.add_child(this._heightProbe);

        for (const actor of [this._heightProbe, pager])
            actor.connectObject('style-changed', queueRefresh, this);
    }

    attach() {
        const {row, _keyboard: keyboard} = this;
        const keys = keyboard._aspectContainer;
        if (row.get_parent() !== keyboard || keys?.get_parent() !== keyboard)
            throw new Error('Unexpected GNOME keyboard hierarchy');

        const children = keyboard.get_children();
        this._rowIndex = children.indexOf(row);
        this._keysIndex = children.indexOf(keys);
        this._content = new KeyboardContent(this, keys);
        keyboard.insert_child_below(this._content, row);
        this._content.add_child(this);
        keyboard.remove_child(row);
        this.insert_child_below(row, this.pager);
        keyboard.remove_child(keys);
        this._content.add_child(keys);
        row.x_expand = true;
        row.clip_to_allocation = true;
        row.add_style_class_name('ibus-osk-candidates');
        row.connectObject('child-added', (_row, button) => this._prepareCandidate(button), this);
        for (const button of row.get_children())
            this._prepareCandidate(button);
    }

    _prepareCandidate(button) {
        const child = button.get_child?.();
        const text = child?.clutter_text ?? child;
        if (!(text instanceof Clutter.Text) || this._originalCandidates.has(text))
            return;

        this._originalCandidates.set(text, {
            ellipsize: text.ellipsize,
            translation: text.translation_y,
        });
        text.ellipsize = Pango.EllipsizeMode.END;
    }

    detach() {
        const {row, _keyboard: keyboard, _originalRow: original} = this;
        const content = this._content;
        if (!content) {
            this.destroy();
            return;
        }
        row.disconnectObject(this);
        for (const button of row.get_children()) {
            const child = button.get_child?.();
            const text = child?.clutter_text ?? child;
            const saved = this._originalCandidates.get(text);
            if (saved) {
                text.ellipsize = saved.ellipsize;
                text.translation_y = saved.translation;
            }
        }
        const keys = keyboard._aspectContainer;
        // Both native actors must survive even if attach() stopped halfway.
        for (const actor of [row, keys]) {
            if (actor.get_parent() !== keyboard)
                actor.get_parent()?.remove_child(actor);
        }
        content.get_parent()?.remove_child(content);
        const moved = [[this._rowIndex, row], [this._keysIndex, keys]];
        for (const [index, actor] of moved.sort(([a], [b]) => a - b)) {
            if (!actor.get_parent())
                keyboard.insert_child_at_index(actor, index);
        }
        row.x_expand = original.expand;
        row.clip_to_allocation = original.clip;
        if (!original.hadClass)
            row.remove_style_class_name('ibus-osk-candidates');
        if (!this.get_parent())
            this.destroy();
        content.destroy();
    }

    setComposition(text, candidates) {
        if (this.label.text !== text)
            this.label.text = text;
        if (this._pagingVisible === candidates)
            return;
        this._pagingVisible = candidates;
        for (const button of [this.previousButton, this.nextButton]) {
            button.opacity = candidates ? 255 : 0;
            button.reactive = candidates;
        }
    }

    setMode(mode) {
        this.modeButton.opacity = mode ? 255 : 0;
        this.modeButton.reactive = !!mode?.activate;
        const label = mode?.label ?? '中/英';
        if (this.modeButton.label !== label)
            this.modeButton.label = label;
        this.modeButton.accessible_name = mode?.name ?? '';
    }

    vfunc_get_preferred_width() {
        return [0, 0];
    }

    vfunc_get_preferred_height() {
        if (!this._heightProbe || !this.pager)
            return [0, 0];

        // Keep height independent of the transient candidates and their fonts.
        const [, rowHeight] = this._heightProbe.get_preferred_height(-1);
        const [, pagerHeight] = this.pager.get_preferred_height(-1);
        const height = Math.ceil(Math.max(rowHeight, pagerHeight));
        return [height, height];
    }

    vfunc_allocate(box) {
        this.set_allocation(box);
        const {preedit, row, pager} = this;

        const width = box.get_width();
        const height = box.get_height();
        const scale = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const keys = this._keyboard._aspectContainer.get_allocation_box();
        const allocatedKeyWidth = keys.get_width();
        const start = allocatedKeyWidth > 0 ? Math.clamp(keys.x1 - box.x1, 0, width) : 0;
        const keyWidth = allocatedKeyWidth > 0 ? Math.min(allocatedKeyWidth, width - start) : width;
        const candidates = row.get_children().filter(button => button.visible);
        const {preeditEnd, left, rowWidth, pagerLeft, pagerRight} = barBounds(
            start, keyWidth, scale, candidates.length,
            row.get_preferred_width(-1), pager.get_preferred_width(-1));
        row.allocate(new Clutter.ActorBox({x1: left, y1: 0,
            x2: left + rowWidth, y2: height}));
        preedit.allocate(new Clutter.ActorBox({x1: start, y1: 0,
            x2: preeditEnd, y2: height}));
        pager.allocate(new Clutter.ActorBox({x1: pagerLeft, y1: 0,
            x2: pagerRight, y2: height}));

        alignText(this.label.clutter_text, this, height, true);
        for (const button of candidates) {
            const child = button.get_child?.();
            const text = child?.clutter_text ?? child;
            if (text instanceof Clutter.Text)
                alignText(text, this, height);
        }
        for (const button of pager.get_children()) {
            if (!button.visible)
                continue;
            const child = button.get_child?.();
            if (child instanceof St.Label)
                alignText(child.clutter_text, this, height);
            else
                child.translation_y = Math.round(height / 2 - localY(child, this) - child.height / 2);
        }
    }
});
