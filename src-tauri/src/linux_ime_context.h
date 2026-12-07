#ifndef MOC_NOTES_LINUX_IME_CONTEXT_H
#define MOC_NOTES_LINUX_IME_CONTEXT_H

#include <webkit2/webkit2.h>

G_BEGIN_DECLS

gboolean moc_notes_install_ime_context(WebKitWebView *view);
/* 1: our context using Fcitx; 0: our context using another module; -1: foreign. */
gint moc_notes_ime_context_uses_fcitx(WebKitInputMethodContext *context);

G_END_DECLS

#endif
