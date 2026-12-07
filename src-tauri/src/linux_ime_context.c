/* Public WebKitGTK/GTK3 input-method adapter for Mộc Notes.
 * Own the GTK context so its client window can be attached even when Tauri has
 * already realized the webview. Only the preedit underline's color is changed;
 * text, key processing, commits and resets remain owned by GTK/the input method.
 */
#include "linux_ime_context.h"
#include <string.h>

typedef struct {
    WebKitInputMethodContext parent_instance;
    GtkIMContext *gtk_context;
    gchar *surrounding;
    gint surrounding_length;
    gint cursor_index;
    gboolean use_preedit;
} MocNotesIMEContext;

typedef struct {
    WebKitInputMethodContextClass parent_class;
} MocNotesIMEContextClass;

G_DEFINE_TYPE(MocNotesIMEContext, moc_notes_ime_context, WEBKIT_TYPE_INPUT_METHOD_CONTEXT)

static MocNotesIMEContext *moc_context(WebKitInputMethodContext *context)
{
    return (MocNotesIMEContext *)context;
}

static void preedit_started(GtkIMContext *gtk_context, MocNotesIMEContext *self)
{
    (void)gtk_context;
    g_signal_emit_by_name(self, "preedit-started");
}

static void preedit_changed(GtkIMContext *gtk_context, MocNotesIMEContext *self)
{
    (void)gtk_context;
    g_signal_emit_by_name(self, "preedit-changed");
}

static void preedit_finished(GtkIMContext *gtk_context, MocNotesIMEContext *self)
{
    (void)gtk_context;
    g_signal_emit_by_name(self, "preedit-finished");
}

static void committed(GtkIMContext *gtk_context, const gchar *text, MocNotesIMEContext *self)
{
    (void)gtk_context;
    g_signal_emit_by_name(self, "committed", text);
}

static gboolean retrieve_surrounding(GtkIMContext *gtk_context, MocNotesIMEContext *self)
{
    if (!self->surrounding)
        return FALSE;
    gtk_im_context_set_surrounding(gtk_context, self->surrounding,
                                   self->surrounding_length, self->cursor_index);
    return TRUE;
}

static gboolean delete_surrounding(GtkIMContext *gtk_context, gint offset,
                                   gint n_chars, MocNotesIMEContext *self)
{
    (void)gtk_context;
    if (n_chars < 0)
        return FALSE;
    g_signal_emit_by_name(self, "delete-surrounding", offset, (guint)n_chars);
    return TRUE;
}

static void sync_preferences(MocNotesIMEContext *self, GParamSpec *spec, gpointer unused)
{
    (void)spec;
    (void)unused;
    if (!self->gtk_context)
        return;
    WebKitInputMethodContext *context = WEBKIT_INPUT_METHOD_CONTEXT(self);
    GtkInputPurpose purpose = GTK_INPUT_PURPOSE_FREE_FORM;
    switch (webkit_input_method_context_get_input_purpose(context)) {
    case WEBKIT_INPUT_PURPOSE_DIGITS: purpose = GTK_INPUT_PURPOSE_DIGITS; break;
    case WEBKIT_INPUT_PURPOSE_NUMBER: purpose = GTK_INPUT_PURPOSE_NUMBER; break;
    case WEBKIT_INPUT_PURPOSE_PHONE: purpose = GTK_INPUT_PURPOSE_PHONE; break;
    case WEBKIT_INPUT_PURPOSE_URL: purpose = GTK_INPUT_PURPOSE_URL; break;
    case WEBKIT_INPUT_PURPOSE_EMAIL: purpose = GTK_INPUT_PURPOSE_EMAIL; break;
    case WEBKIT_INPUT_PURPOSE_PASSWORD: purpose = GTK_INPUT_PURPOSE_PASSWORD; break;
    default: break; /* Free-form and search: GTK3 has no search purpose. */
    }
    WebKitInputHints source = webkit_input_method_context_get_input_hints(context);
    GtkInputHints hints = (source & WEBKIT_INPUT_HINT_SPELLCHECK)
        ? GTK_INPUT_HINT_SPELLCHECK : GTK_INPUT_HINT_NO_SPELLCHECK;
    if (source & WEBKIT_INPUT_HINT_LOWERCASE) hints |= GTK_INPUT_HINT_LOWERCASE;
    if (source & WEBKIT_INPUT_HINT_UPPERCASE_CHARS) hints |= GTK_INPUT_HINT_UPPERCASE_CHARS;
    if (source & WEBKIT_INPUT_HINT_UPPERCASE_WORDS) hints |= GTK_INPUT_HINT_UPPERCASE_WORDS;
    if (source & WEBKIT_INPUT_HINT_UPPERCASE_SENTENCES) hints |= GTK_INPUT_HINT_UPPERCASE_SENTENCES;
    if (source & WEBKIT_INPUT_HINT_INHIBIT_OSK) hints |= GTK_INPUT_HINT_INHIBIT_OSK;
    g_object_set(self->gtk_context, "input-purpose", purpose, "input-hints", hints, NULL);
}

static void set_enable_preedit(WebKitInputMethodContext *context, gboolean enabled)
{
    MocNotesIMEContext *self = moc_context(context);
    self->use_preedit = enabled;
    gtk_im_context_set_use_preedit(self->gtk_context, enabled);
}

static guint utf16_length(const gchar *text, gssize byte_length)
{
    glong units = 0;
    gunichar2 *utf16 = g_utf8_to_utf16(text, byte_length, NULL, &units, NULL);
    guint result = utf16 ? (guint)MIN((guint64)units, G_MAXUINT) : 0;
    g_free(utf16);
    return result;
}

static void get_preedit(WebKitInputMethodContext *context, gchar **text,
                        GList **underlines, guint *cursor_offset)
{
    gchar *preedit = NULL;
    gint cursor = 0;
    gtk_im_context_get_preedit_string(moc_context(context)->gtk_context,
                                      &preedit, NULL, &cursor);
    if (!preedit)
        preedit = g_strdup("");
    if (cursor_offset) {
        /* GTK counts Unicode characters; WebKit's EditingRange counts UTF-16
         * units. Keep the same caret position even after a non-BMP character. */
        glong character_cursor = MIN((glong)MAX(cursor, 0), g_utf8_strlen(preedit, -1));
        const gchar *prefix_end = g_utf8_offset_to_pointer(preedit, character_cursor);
        *cursor_offset = utf16_length(preedit, prefix_end - preedit);
    }
    if (underlines) {
        /* WebKit ranges use UTF-16 code units, not UTF-8 bytes. An explicit
         * transparent range prevents WebKit's absent-range underline fallback. */
        guint end = utf16_length(preedit, -1);
        WebKitInputMethodUnderline *underline = webkit_input_method_underline_new(0, end);
        const GdkRGBA transparent = { 0.0, 0.0, 0.0, 0.0 };
        webkit_input_method_underline_set_color(underline, &transparent);
        *underlines = g_list_append(NULL, underline);
    }
    if (text)
        *text = preedit;
    else
        g_free(preedit);
}

static gboolean filter_key_event(WebKitInputMethodContext *context, GdkEventKey *event)
{
    return gtk_im_context_filter_keypress(moc_context(context)->gtk_context, event);
}

static void notify_focus_in(WebKitInputMethodContext *context)
{
    gtk_im_context_focus_in(moc_context(context)->gtk_context);
}

static void notify_focus_out(WebKitInputMethodContext *context)
{
    gtk_im_context_focus_out(moc_context(context)->gtk_context);
}

static void notify_cursor_area(WebKitInputMethodContext *context, gint x, gint y,
                               gint width, gint height)
{
    GdkRectangle rect = { x, y, width, height };
    gtk_im_context_set_cursor_location(moc_context(context)->gtk_context, &rect);
}

static void notify_surrounding(WebKitInputMethodContext *context, const gchar *text,
                               guint length, guint cursor_index, guint selection_index)
{
    MocNotesIMEContext *self = moc_context(context);
    (void)selection_index; /* GTK3's public surrounding API carries one cursor. */
    g_free(self->surrounding);
    self->surrounding = text ? g_strndup(text, MIN(length, G_MAXINT)) : NULL;
    self->surrounding_length = self->surrounding ? (gint)strlen(self->surrounding) : 0;
    self->cursor_index = (gint)MIN(cursor_index, (guint)self->surrounding_length);
}

static void reset(WebKitInputMethodContext *context)
{
    gtk_im_context_reset(moc_context(context)->gtk_context);
}

static void attach_client_window(GtkWidget *view, MocNotesIMEContext *self)
{
    if (self->gtk_context)
        gtk_im_context_set_client_window(self->gtk_context, gtk_widget_get_window(view));
}

static void detach_client_window(GtkWidget *view, MocNotesIMEContext *self)
{
    (void)view;
    if (self->gtk_context)
        gtk_im_context_set_client_window(self->gtk_context, NULL);
}

static void dispose(GObject *object)
{
    MocNotesIMEContext *self = (MocNotesIMEContext *)object;
    if (self->gtk_context) {
        g_signal_handlers_disconnect_by_data(self->gtk_context, self);
        gtk_im_context_set_client_window(self->gtk_context, NULL);
        g_clear_object(&self->gtk_context);
    }
    g_clear_pointer(&self->surrounding, g_free);
    G_OBJECT_CLASS(moc_notes_ime_context_parent_class)->dispose(object);
}

static void moc_notes_ime_context_class_init(MocNotesIMEContextClass *klass)
{
    G_OBJECT_CLASS(klass)->dispose = dispose;
    WebKitInputMethodContextClass *im = WEBKIT_INPUT_METHOD_CONTEXT_CLASS(klass);
    im->set_enable_preedit = set_enable_preedit;
    im->get_preedit = get_preedit;
    im->filter_key_event = filter_key_event;
    im->notify_focus_in = notify_focus_in;
    im->notify_focus_out = notify_focus_out;
    im->notify_cursor_area = notify_cursor_area;
    im->notify_surrounding = notify_surrounding;
    im->reset = reset;
}

static void moc_notes_ime_context_init(MocNotesIMEContext *self)
{
    self->gtk_context = gtk_im_multicontext_new();
    self->use_preedit = TRUE;
    g_signal_connect(self->gtk_context, "preedit-start", G_CALLBACK(preedit_started), self);
    g_signal_connect(self->gtk_context, "preedit-changed", G_CALLBACK(preedit_changed), self);
    g_signal_connect(self->gtk_context, "preedit-end", G_CALLBACK(preedit_finished), self);
    g_signal_connect(self->gtk_context, "commit", G_CALLBACK(committed), self);
    g_signal_connect(self->gtk_context, "retrieve-surrounding", G_CALLBACK(retrieve_surrounding), self);
    g_signal_connect(self->gtk_context, "delete-surrounding", G_CALLBACK(delete_surrounding), self);
    g_signal_connect(self, "notify::input-purpose", G_CALLBACK(sync_preferences), NULL);
    g_signal_connect(self, "notify::input-hints", G_CALLBACK(sync_preferences), NULL);
    sync_preferences(self, NULL, NULL);
}

gboolean moc_notes_install_ime_context(WebKitWebView *view)
{
    g_return_val_if_fail(WEBKIT_IS_WEB_VIEW(view), FALSE);
    WebKitInputMethodContext *current = webkit_web_view_get_input_method_context(view);
    if (current && G_TYPE_CHECK_INSTANCE_TYPE(current, moc_notes_ime_context_get_type()))
        return TRUE;
    MocNotesIMEContext *self = g_object_new(moc_notes_ime_context_get_type(), NULL);
    if (current) {
        webkit_input_method_context_set_input_purpose(WEBKIT_INPUT_METHOD_CONTEXT(self),
            webkit_input_method_context_get_input_purpose(current));
        webkit_input_method_context_set_input_hints(WEBKIT_INPUT_METHOD_CONTEXT(self),
            webkit_input_method_context_get_input_hints(current));
    }
    /* These object-bound handlers disappear if this context is replaced. */
    g_signal_connect_object(view, "realize", G_CALLBACK(attach_client_window), self, G_CONNECT_AFTER);
    g_signal_connect_object(view, "unrealize", G_CALLBACK(detach_client_window), self, 0);
    if (gtk_widget_get_realized(GTK_WIDGET(view)))
        attach_client_window(GTK_WIDGET(view), self);
    webkit_web_view_set_input_method_context(view, WEBKIT_INPUT_METHOD_CONTEXT(self));
    gboolean installed = webkit_web_view_get_input_method_context(view) == WEBKIT_INPUT_METHOD_CONTEXT(self);
    g_object_unref(self);
    return installed;
}

gint moc_notes_ime_context_uses_fcitx(WebKitInputMethodContext *context)
{
    if (!context || !G_TYPE_CHECK_INSTANCE_TYPE(context, moc_notes_ime_context_get_type()))
        return -1;
    MocNotesIMEContext *self = moc_context(context);
    /* Refresh the actual slave choice if GtkSettings changed during this run. */
    gtk_im_context_set_use_preedit(self->gtk_context, self->use_preedit);
    const gchar *id = gtk_im_multicontext_get_context_id(GTK_IM_MULTICONTEXT(self->gtk_context));
    return g_strcmp0(id, "fcitx") == 0 ? 1 : 0;
}
