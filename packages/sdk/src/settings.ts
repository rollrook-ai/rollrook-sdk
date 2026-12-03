import { Bridge } from "./bridge.js";
import type { JsonValue, SettingValues } from "./types.js";
import { Wire } from "./wire.js";

/**
 * The settings the manifest declares, which RollRook shows under Plugins in
 * its Settings. A change, here or there, arrives as `settings.changed`.
 */
export class SettingsApi {
    /**
     * @returns each setting's value, or its default when unset
     */
    async get(): Promise<SettingValues> {
        return Wire.setting_values(await Bridge.call("settings.get"));
    }

    /**
     * Change a setting; RollRook checks the value against the setting's type.
     *
     * @param key - the setting's key, as the manifest declares it
     * @param value - the new value
     */
    async set(key: string, value: JsonValue): Promise<void> {
        await Bridge.call("settings.set", {
            key,
            value,
        });
    }
}
