// GTK 3 test module. Load only into the isolated benchmark process.
#include <webkit2/webkit2.h>
#include <stdio.h>

static void receive(WebKitUserContentManager *manager, WebKitJavascriptResult *result, gpointer data) {
    gchar *json = jsc_value_to_string(webkit_javascript_result_get_js_value(result));
    printf("BENCH %s\n", json);
    fflush(stdout);
    g_free(json);
}

static WebKitWebView *find_view(GtkWidget *widget) {
    if (WEBKIT_IS_WEB_VIEW(widget)) return WEBKIT_WEB_VIEW(widget);
    if (!GTK_IS_CONTAINER(widget)) return NULL;
    GList *children = gtk_container_get_children(GTK_CONTAINER(widget));
    WebKitWebView *view = NULL;
    for (GList *it = children; it && !view; it = it->next)
        view = find_view(it->data);
    g_list_free(children);
    return view;
}

static gboolean attach(gpointer unused) {
    GList *windows = gtk_window_list_toplevels();
    WebKitWebView *view = NULL;
    for (GList *it = windows; it && !view; it = it->next)
        view = find_view(it->data);
    g_list_free(windows);
    if (!view || !webkit_web_view_get_uri(view)) return G_SOURCE_CONTINUE;
    WebKitUserContentManager *manager = webkit_web_view_get_user_content_manager(view);
    g_signal_connect(manager, "script-message-received::bench", G_CALLBACK(receive), NULL);
    webkit_user_content_manager_register_script_message_handler(manager, "bench");
    gchar *source = NULL;
    g_assert(g_file_get_contents(g_getenv("NOTES_PROBE"), &source, NULL, NULL));
    gchar *js = g_strdup_printf("window.cycles=%d;\n%s", atoi(g_getenv("NOTES_CYCLES")), source);
    WebKitUserScript *script = webkit_user_script_new(js, WEBKIT_USER_CONTENT_INJECT_TOP_FRAME,
        WEBKIT_USER_SCRIPT_INJECT_AT_DOCUMENT_END, NULL, NULL);
    webkit_user_content_manager_add_script(manager, script);
    webkit_user_script_unref(script);
    webkit_web_view_evaluate_javascript(view, js, -1, NULL, NULL, NULL, NULL, NULL);
    g_free(js);
    g_free(source);
    return G_SOURCE_REMOVE;
}

G_MODULE_EXPORT void gtk_module_init(int *argc, char ***argv) {
    g_timeout_add(10, attach, NULL);
}
