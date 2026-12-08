import { Bridge } from "./bridge.js";
import { InvalidParamsError } from "./errors.js";
import type { GroupStat, JsonObject, StatTone, TickerItem, WindowGroup } from "./types.js";
import { Wire } from "./wire.js";

/**
 * RollRook's window groups, and what the plugin shows on them. Needs the
 * `groups.read` permission: `list` gives every stage's groups, and
 * `groups.changed` follows them. With `contributes.groupStats` the plugin
 * shows counts in each group's row of the sidebar (`publish_stats`); with
 * `contributes.groupTicker` a ticker at the right of a group's tab bar
 * (`publish_ticker`). Each publish replaces everything the plugin showed
 * before; a group id that names no group is kept, not refused.
 */
export class GroupsApi {
    /** The most stats one group shows from one plugin. */
    static readonly STATS_PER_GROUP_LIMIT = 3;

    /** The most ticker items one group takes from one plugin. */
    static readonly TICKER_ITEM_LIMIT = 20;

    /** The most groups one publish names. */
    static readonly GROUP_LIMIT = 500;

    /** The longest a stat's id may be. */
    static readonly STAT_ID_MAX_LENGTH = 40;

    /** The largest a stat's count may be. */
    static readonly STAT_COUNT_MAX = 99_999;

    /** The longest a stat's label may be. */
    static readonly STAT_LABEL_MAX_LENGTH = 80;

    /** The longest a ticker item's id may be. */
    static readonly TICKER_ID_MAX_LENGTH = 200;

    /** The longest a ticker item's text may be. */
    static readonly TICKER_TEXT_MAX_LENGTH = 120;

    /** The longest a ticker item's detail may be. */
    static readonly TICKER_DETAIL_MAX_LENGTH = 60;

    /**
     * An icon's name, as RollRook's interface icons are named: lowercase
     * letters and digits in words joined by single dashes. RollRook refuses
     * a well-formed name it does not ship.
     */
    static readonly ICON_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

    /** The tones a stat or a ticker item may take. */
    static readonly LIST_TONES: readonly StatTone[] = ["normal", "caution"];

    /**
     * @returns every stage's window groups, in the sidebar's order, stage by stage
     */
    async list(): Promise<WindowGroup[]> {
        return Wire.window_groups(await Bridge.call("groups.list"));
    }

    /**
     * Replace the counts the plugin shows in window groups' sidebar rows.
     * Needs `contributes.groupStats`. The active group's row shows every
     * stat, the other rows only `caution` ones.
     *
     * @param map_stats - each group's stats by its id, at most 3 a group, in the order shown
     * @throws InvalidParamsError when more than 500 groups are named, a group has more than 3 stats or two with one id, or a stat has a bad id, icon, count, label or tone
     */
    async publish_stats(map_stats: Readonly<Record<string, readonly GroupStat[]>>): Promise<void> {
        const what = "groups.publishStats";
        const map_wire: JsonObject = {};
        for (const [group_id, list_stats] of GroupsApi.groups_of(map_stats, what)) {
            GroupsApi.check_stats(group_id, list_stats);
            map_wire[group_id] = list_stats.map((stat: GroupStat) => Wire.group_stat_to_wire(stat));
        }
        await Bridge.call(what, {
            stats: map_wire,
        });
    }

    /**
     * Replace the ticker the plugin shows in window groups' tab bars. Needs
     * `contributes.groupTicker`. Items show in the order given, so put what
     * matters most first; a click arrives as `ticker.open`.
     *
     * @param map_tickers - each group's ticker items by its id, at most 20 a group
     * @throws InvalidParamsError when more than 500 groups are named, a group has more than 20 items or two with one id, or an item has a bad id, text, detail or tone
     */
    async publish_ticker(map_tickers: Readonly<Record<string, readonly TickerItem[]>>): Promise<void> {
        const what = "groups.publishTicker";
        const map_wire: JsonObject = {};
        for (const [group_id, list_items] of GroupsApi.groups_of(map_tickers, what)) {
            GroupsApi.check_ticker(group_id, list_items);
            map_wire[group_id] = list_items.map((item: TickerItem) => Wire.ticker_item_to_wire(item));
        }
        await Bridge.call(what, {
            tickers: map_wire,
        });
    }

    /**
     * Check one group's stats against what RollRook takes.
     *
     * @param group_id - the group they show in
     * @param list_stats - the group's stats
     * @throws InvalidParamsError naming the first fault
     */
    static check_stats(group_id: string, list_stats: readonly GroupStat[]): void {
        const what = "groups.publishStats";
        if (list_stats.length > GroupsApi.STATS_PER_GROUP_LIMIT) {
            throw new InvalidParamsError(`the group ${group_id} has more than ${GroupsApi.STATS_PER_GROUP_LIMIT} stats`, what);
        }
        for (const stat of list_stats) {
            GroupsApi.check_stat(stat, group_id);
        }
        GroupsApi.check_unique(list_stats.map((stat: GroupStat) => stat.id), group_id, "stats", what);
    }

    /**
     * Check one group's ticker items against what RollRook takes.
     *
     * @param group_id - the group they show in
     * @param list_items - the group's ticker items
     * @throws InvalidParamsError naming the first fault
     */
    static check_ticker(group_id: string, list_items: readonly TickerItem[]): void {
        const what = "groups.publishTicker";
        if (list_items.length > GroupsApi.TICKER_ITEM_LIMIT) {
            throw new InvalidParamsError(`the group ${group_id} has more than ${GroupsApi.TICKER_ITEM_LIMIT} ticker items`, what);
        }
        for (const item of list_items) {
            GroupsApi.check_ticker_item(item, group_id);
        }
        GroupsApi.check_unique(list_items.map((item: TickerItem) => item.id), group_id, "ticker items", what);
    }

    /**
     * Check one stat against what RollRook takes.
     *
     * @param stat - a group stat
     * @param group_id - the group it shows in, for the message
     * @throws InvalidParamsError naming the first fault
     */
    static check_stat(stat: GroupStat, group_id: string): void {
        const what = "groups.publishStats";
        if (stat.id === "" || stat.id.length > GroupsApi.STAT_ID_MAX_LENGTH) {
            throw new InvalidParamsError(`a stat's id in the group ${group_id} is 1 to ${GroupsApi.STAT_ID_MAX_LENGTH} characters`, what);
        }
        if (!GroupsApi.ICON_PATTERN.test(stat.icon)) {
            throw new InvalidParamsError(`the stat ${stat.id}'s icon ${stat.icon} is not an icon name: lowercase letters, digits and dashes`, what);
        }
        if (!Number.isInteger(stat.count) || stat.count < 0 || stat.count > GroupsApi.STAT_COUNT_MAX) {
            throw new InvalidParamsError(`the stat ${stat.id}'s count is an integer 0 to ${GroupsApi.STAT_COUNT_MAX}`, what);
        }
        if (stat.label.trim() === "" || stat.label.length > GroupsApi.STAT_LABEL_MAX_LENGTH) {
            throw new InvalidParamsError(`the stat ${stat.id}'s label is 1 to ${GroupsApi.STAT_LABEL_MAX_LENGTH} characters`, what);
        }
        GroupsApi.check_tone(stat.tone, `the stat ${stat.id}`, what);
    }

    /**
     * Check one ticker item against what RollRook takes.
     *
     * @param item - a ticker item
     * @param group_id - the group it shows in, for the message
     * @throws InvalidParamsError naming the first fault
     */
    static check_ticker_item(item: TickerItem, group_id: string): void {
        const what = "groups.publishTicker";
        if (item.id === "" || item.id.length > GroupsApi.TICKER_ID_MAX_LENGTH) {
            throw new InvalidParamsError(`a ticker item's id in the group ${group_id} is 1 to ${GroupsApi.TICKER_ID_MAX_LENGTH} characters`, what);
        }
        if (item.text.trim() === "" || item.text.length > GroupsApi.TICKER_TEXT_MAX_LENGTH) {
            throw new InvalidParamsError(`the ticker item ${item.id}'s text is 1 to ${GroupsApi.TICKER_TEXT_MAX_LENGTH} characters`, what);
        }
        if (item.detail !== undefined && item.detail.length > GroupsApi.TICKER_DETAIL_MAX_LENGTH) {
            throw new InvalidParamsError(`the ticker item ${item.id}'s detail is at most ${GroupsApi.TICKER_DETAIL_MAX_LENGTH} characters`, what);
        }
        GroupsApi.check_tone(item.tone, `the ticker item ${item.id}`, what);
    }

    /**
     * Check the groups a publish names: at most 500, none with an empty id.
     *
     * @param map_by_group - the publish's values by group id
     * @param what - the method, for the error
     * @returns the groups' ids and values
     * @throws InvalidParamsError naming the first fault
     */
    static groups_of<T>(map_by_group: Readonly<Record<string, readonly T[]>>, what: string): Array<[string, readonly T[]]> {
        const list_entries = Object.entries(map_by_group);
        if (list_entries.length > GroupsApi.GROUP_LIMIT) {
            throw new InvalidParamsError(`at most ${GroupsApi.GROUP_LIMIT} groups`, what);
        }
        for (const [group_id, list_values] of list_entries) {
            if (group_id === "") {
                throw new InvalidParamsError("a group id is empty", what);
            }
            if (!Array.isArray(list_values)) {
                throw new InvalidParamsError(`the group ${group_id}'s value is not an array`, what);
            }
        }
        return list_entries;
    }

    private static check_unique(list_ids: readonly string[], group_id: string, noun: string, what: string): void {
        const set_ids = new Set<string>();
        for (const id of list_ids) {
            if (set_ids.has(id)) {
                throw new InvalidParamsError(`two ${noun} in the group ${group_id} have the id ${id}`, what);
            }
            set_ids.add(id);
        }
    }

    private static check_tone(tone: unknown, subject: string, what: string): void {
        if (tone !== undefined && !GroupsApi.LIST_TONES.some((known: StatTone) => known === tone)) {
            throw new InvalidParamsError(`${subject}'s tone ${String(tone)} is not normal or caution`, what);
        }
    }
}
