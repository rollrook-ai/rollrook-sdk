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
}
