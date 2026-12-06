import { Bridge } from "./bridge.js";
import type { Person } from "./types.js";
import { Wire } from "./wire.js";

/**
 * The people the user set down in RollRook's People: the names Raven's
 * mentions use and the addresses their mail comes from. Needs the
 * `people.read` permission. A person's `id` stays the same while they are
 * kept, so a plugin can link what it keeps to them.
 */
export class PeopleApi {
    /**
     * @returns everyone the user set down, by name
     */
    async list(): Promise<Person[]> {
        const record = Wire.record(await Bridge.call("people.list"), "people.list reply");
        return Wire.array(record, "people", "people.list reply").map((person: unknown) => Wire.person(person));
    }

    /**
     * Add someone to People, as the user does there. Needs `people.write`.
     *
     * @param name - their name
     * @param list_addresses - the addresses their mail comes from
     * @returns the new person's id
     */
    async add(name: string, list_addresses: readonly string[]): Promise<string> {
        const record = Wire.record(await Bridge.call("people.add", {
            name,
            addresses: [...list_addresses],
        }), "people.add reply");
        return Wire.string(record, "id", "people.add reply");
    }
}
