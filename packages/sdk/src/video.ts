import { Bridge } from "./bridge.js";

/** Chrome tabs' videos in RollRook's sidebar. Needs the `video` permission. */
export class VideoApi {
    /**
     * Show a tab's video in the sidebar, or hide it if it shows.
     *
     * @param session_id - the Chrome session, as an audio track's target names it
     * @param tab_id - the tab
     */
    async toggle_picture(session_id: number, tab_id: number): Promise<void> {
        await Bridge.call("video.togglePicture", {
            sessionId: session_id,
            tabId: tab_id,
        });
    }
}
