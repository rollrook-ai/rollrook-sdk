import { Bridge } from "./bridge.js";
import { InvalidParamsError } from "./errors.js";
import type { MentionItem } from "./types.js";
import { Wire } from "./wire.js";

/**
 * The plugin's items the user can `@` mention to RollRook's assistant. The
 * manifest declares `contributes.mentions` with the tool, one of its own
 * `contributes.raven.tools`, that reads an item by `{ id }`; each publish
 * replaces every item the plugin offered before. RollRook offers the items
 * among the `@` suggestions of the assistant's box, matched by title and
 * index; a request that names one tells the assistant its title and index
 * and the tool that reads it, which the assistant then calls for what the
 * request needs, so nothing large rides in every request.
 */
export class MentionsApi {
    /** The most items RollRook takes from one plugin. */
    static readonly ITEM_LIMIT = 500;

    /** The longest an item's id may be. */
    static readonly ID_MAX_LENGTH = 200;

    /** The longest an item's title or subtitle may be. */
    static readonly TEXT_MAX_LENGTH = 200;

    /** The longest an item's kind may be, such as `Meeting`. */
    static readonly KIND_MAX_LENGTH = 40;

    /**
     * An item's index, the short id the user reads and writes, such as
     * `MTG-0042`: letters, digits, dashes and underscores, a letter or digit
     * first, at most 32 characters, so it reads as one word after an `@`.
     */
    static readonly INDEX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;

    /**
     * Replace the items the plugin offers to `@` mentions.
     *
     * @param list_items - every item to offer; RollRook ranks them, the most recently updated first among equals
     * @throws InvalidParamsError when there are more than 500 items, two share an id or an index, or one has an empty or long id, title or kind, a long subtitle, an index that is not one word, or an `updated_at` that is not ISO 8601
     */
    async publish(list_items: readonly MentionItem[]): Promise<void> {
        if (list_items.length > MentionsApi.ITEM_LIMIT) {
            throw new InvalidParamsError(`at most ${MentionsApi.ITEM_LIMIT} mention items`, "mentions.publish");
        }
        const set_ids = new Set<string>();
        const set_indices = new Set<string>();
        for (const item of list_items) {
            MentionsApi.check(item);
            if (set_ids.has(item.id)) {
                throw new InvalidParamsError(`two mention items have the id ${item.id}`, "mentions.publish");
            }
            set_ids.add(item.id);
            if (item.index !== undefined) {
                const folded = item.index.toLowerCase();
                if (set_indices.has(folded)) {
                    throw new InvalidParamsError(`two mention items have the index ${item.index}`, "mentions.publish");
                }
                set_indices.add(folded);
            }
        }
        await Bridge.call("mentions.publish", {
            items: list_items.map((item: MentionItem) => Wire.mention_item_to_wire(item)),
        });
    }

    /**
     * Check one item against what RollRook takes.
     *
     * @param item - a mention item
     * @throws InvalidParamsError naming the first fault
     */
    static check(item: MentionItem): void {
        const what = "mentions.publish";
        if (item.id === "" || item.id.length > MentionsApi.ID_MAX_LENGTH) {
            throw new InvalidParamsError(`a mention item's id is 1 to ${MentionsApi.ID_MAX_LENGTH} characters`, what);
        }
        if (item.title.trim() === "" || item.title.length > MentionsApi.TEXT_MAX_LENGTH) {
            throw new InvalidParamsError(`the mention item ${item.id}'s title is 1 to ${MentionsApi.TEXT_MAX_LENGTH} characters`, what);
        }
        if (item.subtitle !== undefined && item.subtitle.length > MentionsApi.TEXT_MAX_LENGTH) {
            throw new InvalidParamsError(`the mention item ${item.id}'s subtitle is at most ${MentionsApi.TEXT_MAX_LENGTH} characters`, what);
        }
        if (item.kind.trim() === "" || item.kind.length > MentionsApi.KIND_MAX_LENGTH) {
            throw new InvalidParamsError(`the mention item ${item.id}'s kind is 1 to ${MentionsApi.KIND_MAX_LENGTH} characters`, what);
        }
        if (item.index !== undefined && !MentionsApi.INDEX_PATTERN.test(item.index)) {
            throw new InvalidParamsError(`the mention item ${item.id}'s index ${item.index} is not one word of letters, digits, dashes and underscores`, what);
        }
        if (Number.isNaN(new Date(item.updated_at).getTime())) {
            throw new InvalidParamsError(`the mention item ${item.id}'s updated_at is not an ISO 8601 time`, what);
        }
    }
}
