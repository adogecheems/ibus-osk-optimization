/* SPDX-License-Identifier: GPL-2.0-or-later */

// Blur My Shell can miss the first usable allocation of the keyboard.
// Check once before paint after a relevant change, including when the
// opening animation makes the surface visible after allocation.
export function watchKeyboardBlur(keyboard, owner) {
    let paintId = 0;
    function cancelPaint() {
        if (paintId)
            global.stage.disconnect(paintId);
        paintId = 0;
    }

    function queueCheck() {
        if (!keyboard.mapped || !global.blur_my_shell?._popup?.enabled) {
            cancelPaint();
            return;
        }
        if (paintId)
            return;
        paintId = global.stage.connect('before-paint', () => {
            cancelPaint();
            const popup = global.blur_my_shell?._popup;
            if (!popup?.enabled || !keyboard.visible || !keyboard.has_allocation())
                return;
            const surface = popup.surfaces?.get?.(keyboard);
            if (surface?.actor && !surface.actor.visible && surface.is_visible?.() &&
                surface.placement?.get_surface_geometry?.() && surface.fade?.get_opacity?.() > 0)
                surface.queue_update?.();
        });
    }

    // The after-handler must outlive removal of the keyboard's children.
    const destroyId = keyboard.connect_after('destroy', () => {
        cancelPaint();
        global.blur_my_shell?._popup?.forget_detached_actor?.(keyboard);
    });
    try {
        keyboard.connectObject(
            'notify::allocation', queueCheck,
            'notify::mapped', queueCheck,
            'visibility-changed', queueCheck,
            'notify::translation-y', queueCheck, owner);
        queueCheck();
    } catch (error) {
        cancelPaint();
        keyboard.disconnect(destroyId);
        throw error;
    }
    return () => {
        cancelPaint();
        keyboard.disconnect(destroyId);
    };
}
