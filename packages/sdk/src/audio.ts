import { Bridge } from "./bridge.js";
import type { AudioActivity, AudioSettings, AudioStatus, AudioTarget, AudioTrack } from "./types.js";
import { Wire } from "./wire.js";

/**
 * RollRook's mixer: the sound of each app and Chrome tab, and its meters.
 * Needs the `audio` permission. Changes arrive as `audio.tracks`, meters as
 * `audio.levels`.
 */
export class AudioApi {
    /**
     * @returns whether the mixer is on and may capture sound
     */
    async status(): Promise<AudioStatus> {
        const record = Wire.record(await Bridge.call("audio.status"), "audio.status reply");
        return {
            is_enabled: Wire.boolean(record, "isEnabled", "audio.status reply"),
            is_permitted: Wire.boolean(record, "isPermitted", "audio.status reply"),
        };
    }

    /**
     * Turn the mixer on or off.
     *
     * @param is_enabled - whether it should be on
     */
    async enable(is_enabled: boolean): Promise<void> {
        await Bridge.call("audio.enable", { isEnabled: is_enabled });
    }

    /**
     * Ask macOS for permission to capture sound.
     *
     * @returns whether it is granted
     */
    async request_permission(): Promise<boolean> {
        const record = Wire.record(await Bridge.call("audio.requestPermission"), "audio.requestPermission reply");
        return Wire.boolean(record, "isPermitted", "audio.requestPermission reply");
    }

    /**
     * @returns the tracks the mixer shows
     */
    async list(): Promise<AudioTrack[]> {
        return Wire.audio_tracks(await Bridge.call("audio.list")).list_tracks;
    }

    /**
     * Change some of a track's settings; RollRook clamps each value.
     *
     * @param target - the track
     * @param settings - the settings to change
     */
    async update(target: AudioTarget, settings: Partial<AudioSettings>): Promise<void> {
        await Bridge.call("audio.update", {
            target: Wire.audio_target_to_wire(target),
            settings: Wire.audio_settings_to_wire(settings),
        });
    }

    /**
     * Put a track's settings back as they were.
     *
     * @param target - the track
     */
    async reset(target: AudioTarget): Promise<void> {
        await Bridge.call("audio.reset", { target: Wire.audio_target_to_wire(target) });
    }

    /**
     * Start or stop the meters: `audio.levels` arrives while they are on and the view shows.
     *
     * @param is_on - whether the meters run
     */
    async meters(is_on: boolean): Promise<void> {
        await Bridge.call("audio.meters", { isOn: is_on });
    }

    /**
     * Which apps other than RollRook produce sound now, as Core Audio reports
     * each app's output running; no meter is read. Needs `audio:activity` (or
     * `audio`), and works whether the mixer is on or off. Each change arrives
     * as `audio.activity`.
     *
     * @returns whether any app plays, and which
     */
    async activity(): Promise<AudioActivity> {
        return Wire.audio_activity(await Bridge.call("audio.activity"));
    }

    /**
     * The key a track's levels arrive under in `audio.levels`.
     *
     * @param target - the track
     * @returns `app:<bundleId>` or `tab:<sessionId>:<tabId>`
     */
    static level_key(target: AudioTarget): string {
        return target.kind === "app"
            ? `app:${target.bundle_id}`
            : `tab:${target.session_id}:${target.tab_id}`;
    }
}
