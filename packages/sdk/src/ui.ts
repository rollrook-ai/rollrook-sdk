import { Bridge } from "./bridge.js";
import type { SettingsPane } from "./types.js";
import { Wire } from "./wire.js";

/** RollRook's own surfaces around the plugin's views. */
export class UiApi {
    /** Each settings pane's wire name, by the SDK's name. */
    static readonly map_pane_names: Record<SettingsPane, string> = {
        plugin: "plugin",
        code_agents: "codeAgents",
        models: "models",
    };

    /**
     * Show a short message in RollRook.
     *
     * @param text - the message
     */
    async toast(text: string): Promise<void> {
        await Bridge.call("ui.toast", { text });
    }

    /**
     * Show a badge on the view's dock tab or strip button.
     *
     * @param text - the badge; `""` shows a dot, undefined clears it
     */
    async badge(text: string | undefined): Promise<void> {
        await Bridge.call("ui.badge", { text: text ?? null });
    }

    /**
     * Show a line under a sidebar view's strip button.
     *
     * @param text - the line, or undefined to clear it
     */
    async caption(text: string | undefined): Promise<void> {
        await Bridge.call("ui.caption", { text: text ?? null });
    }

    /**
     * Set a footbar view's width.
     *
     * @param width - the width in points
     */
    async width(width: number): Promise<void> {
        await Bridge.call("ui.width", { width });
    }

    /**
     * Set the height of a settings view, or of the popover this page is.
     *
     * @param height - the height in points, from 1 to 800
     */
    async height(height: number): Promise<void> {
        await Bridge.call("ui.height", { height });
    }

    /**
     * Tell the assistant in the dock what this sidebar view's page shows:
     * while the page shows, a chip over the assistant's box carries the
     * title, and each request sent with it tells the assistant the detail.
     * Call it again as what the page shows changes.
     *
     * @param title - a short name of what is shown, 1 to 80 characters; undefined takes the chip away
     * @param detail - a few sentences for the assistant, at most 2000 characters: what is open, with the ids its tools take
     */
    async context(title: string | undefined, detail = ""): Promise<void> {
        await Bridge.call("ui.context", title === undefined ? { title: null } : { title, detail });
    }

    /**
     * Ask the user where to save a PDF, then print the page into it as its
     * `@media print` styles lay it out, backgrounds included, each page the
     * size given; text and drawings stay vector. Lay out what to print
     * before calling, one `break-after: page` sheet per page.
     *
     * @param options - the suggested file name and each page's size in points, 72 to 4000
     * @returns whether it was saved; false when the user cancelled
     */
    async export_pdf(options: { file_name: string; width: number; height: number }): Promise<boolean> {
        const record = Wire.record(await Bridge.call("ui.exportPDF", {
            fileName: options.file_name,
            width: options.width,
            height: options.height,
        }), "ui.exportPDF reply");
        return record["isSaved"] === true;
    }

    /**
     * Show one of the plugin's dock or sidebar views.
     *
     * @param view_id - the view's id in the manifest
     */
    async open_view(view_id: string): Promise<void> {
        await Bridge.call("ui.openView", { viewId: view_id });
    }

    /**
     * Open one of the plugin's popover views, anchored to this view.
     *
     * @param view_id - the popover's id in the manifest
     */
    async popover(view_id: string): Promise<void> {
        await Bridge.call("ui.popover", { viewId: view_id });
    }

    /** Close the popover this view opened, or this view if it is the popover. */
    async close_popover(): Promise<void> {
        await Bridge.call("ui.closePopover");
    }

    /**
     * Open RollRook's Settings.
     *
     * @param pane - the plugin's own settings (its declared settings and its settings view), the code agent accounts, or RollRook's local models
     */
    async open_settings(pane: SettingsPane): Promise<void> {
        await Bridge.call("ui.openSettings", { pane: UiApi.map_pane_names[pane] });
    }
}
