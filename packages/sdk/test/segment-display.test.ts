import { describe, expect, it } from "vitest";
import { SegmentDisplay } from "../src/index.js";

describe("SegmentDisplay", () => {
    it("measures text as RollRook's displays do", () => {
        const display = new SegmentDisplay({ digit_height: 9 });
        expect(display.width_of("09:41")).toBeCloseTo(9 * 0.58 * 4 + 9 * 0.26 + 9 * 0.2 * 4 + 9 * 0.08, 5);
        expect(display.width_of("T-1d12")).toBeCloseTo(9 * 0.58 * 5 + 9 * 0.34 + 9 * 0.2 * 5 + 9 * 0.08, 5);
    });

    it("lights a digit's segments and leaves the rest of its cell faint", () => {
        const svg = new SegmentDisplay({ digit_height: 9 }).render("1");
        expect(svg.querySelector(".lit:not(.stroke)")?.getAttribute("d")?.match(/Z/g)).toHaveLength(2);
        expect(svg.querySelector(".unlit:not(.stroke)")?.getAttribute("d")?.match(/Z/g)).toHaveLength(5);
    });

    it("draws letters on fourteen segments and dashes lit", () => {
        const svg = new SegmentDisplay({ digit_height: 9 }).render("T-");
        expect(svg.querySelector(".lit:not(.stroke)")?.getAttribute("d")?.match(/Z/g)).toHaveLength(4);
        expect(svg.querySelector(".unlit:not(.stroke)")?.getAttribute("d")?.match(/Z/g)).toHaveLength(7);
        expect(svg.querySelector(".unlit.stroke")?.getAttribute("d")?.match(/M/g)).toHaveLength(4);
    });

    it("draws colons lit and steady", () => {
        const svg = new SegmentDisplay({ digit_height: 9 }).render(":");
        expect(svg.querySelector(".lit:not(.stroke)")?.getAttribute("d")?.match(/Z/g)).toHaveLength(2);
        expect(svg.querySelector(".unlit:not(.stroke)")?.getAttribute("d")).toBe("");
        expect(svg.getAttribute("class")).toBe("rr-segment-display");
    });
});
