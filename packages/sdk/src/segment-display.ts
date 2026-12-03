/** A segment of a character cell: the seven of a digit, and for letters the middle split in two, a center stroke in two halves and four diagonals. */
export type Segment =
    | "top"
    | "top_right"
    | "bottom_right"
    | "bottom"
    | "bottom_left"
    | "top_left"
    | "middle"
    | "middle_left"
    | "middle_right"
    | "center_top"
    | "center_bottom"
    | "diagonal_top_left"
    | "diagonal_top_right"
    | "diagonal_bottom_left"
    | "diagonal_bottom_right";

/** A point of a segment's outline, before the display leans. */
export interface SegmentPoint {
    x: number;
    y: number;
}

/** How a display is drawn. */
export interface SegmentDisplayOptions {
    /** A digit's height in CSS pixels. */
    digit_height: number;
    /** Whether the colons blink with the seconds, lit on even ones. */
    is_blinking?: boolean;
}

/**
 * Text drawn as RollRook's segment displays draw it, as on a digital clock:
 * digits on seven segments, letters on fourteen as an alphanumeric display
 * draws them, colons and dashes between; unlit segments faintly showing in
 * the lit color, and in the dark theme a glow around what is lit. The
 * drawing is an SVG in `currentColor`, which `theme.css` sets to
 * `--rr-segment`; set `color` on it for another.
 */
export class SegmentDisplay {
    /** Every segment of a cell, in drawing order. */
    static readonly LIST_SEGMENTS: readonly Segment[] = [
        "top",
        "top_right",
        "bottom_right",
        "bottom",
        "bottom_left",
        "top_left",
        "middle",
        "middle_left",
        "middle_right",
        "center_top",
        "center_bottom",
        "diagonal_top_left",
        "diagonal_top_right",
        "diagonal_bottom_left",
        "diagonal_bottom_right",
    ];

    /** The seven segments of a digit's cell. */
    static readonly LIST_DIGIT_SEGMENTS: readonly Segment[] = [
        "top",
        "top_right",
        "bottom_right",
        "bottom",
        "bottom_left",
        "top_left",
        "middle",
    ];

    /** The segments each character lights; a character drawn only with digit segments gets a digit's cell. */
    static readonly map_glyph_segments: Record<string, readonly Segment[]> = {
        "0": ["top", "top_right", "bottom_right", "bottom", "bottom_left", "top_left"],
        "1": ["top_right", "bottom_right"],
        "2": ["top", "top_right", "middle", "bottom_left", "bottom"],
        "3": ["top", "top_right", "middle", "bottom_right", "bottom"],
        "4": ["top_left", "middle", "top_right", "bottom_right"],
        "5": ["top", "top_left", "middle", "bottom_right", "bottom"],
        "6": ["top", "top_left", "middle", "bottom_left", "bottom_right", "bottom"],
        "7": ["top", "top_right", "bottom_right"],
        "8": ["top", "top_right", "bottom_right", "bottom", "bottom_left", "top_left", "middle"],
        "9": ["top", "top_right", "bottom_right", "bottom", "top_left", "middle"],
        "a": ["top", "top_right", "middle", "bottom_left", "bottom", "bottom_right"],
        "d": ["top_right", "bottom_right", "bottom", "bottom_left", "middle"],
        "e": ["top", "top_right", "top_left", "middle", "bottom_left", "bottom"],
        "h": ["top_left", "bottom_left", "middle", "bottom_right"],
        "i": ["center_bottom"],
        "n": ["middle", "bottom_left", "bottom_right"],
        "o": ["middle", "bottom_left", "bottom", "bottom_right"],
        "r": ["middle", "bottom_left"],
        "t": ["top_left", "middle", "bottom_left", "bottom"],
        "u": ["bottom_left", "bottom", "bottom_right"],
        "A": ["top", "top_right", "bottom_right", "top_left", "bottom_left", "middle_left", "middle_right"],
        "D": ["top", "top_right", "bottom_right", "bottom", "center_top", "center_bottom"],
        "E": ["top", "top_left", "bottom_left", "bottom", "middle_left"],
        "F": ["top", "top_left", "bottom_left", "middle_left"],
        "H": ["top_left", "bottom_left", "top_right", "bottom_right", "middle_left", "middle_right"],
        "I": ["top", "bottom", "center_top", "center_bottom"],
        "M": ["top_left", "bottom_left", "top_right", "bottom_right", "diagonal_top_left", "diagonal_top_right"],
        "N": ["top_left", "bottom_left", "top_right", "bottom_right", "diagonal_top_left", "diagonal_bottom_right"],
        "O": ["top", "top_right", "bottom_right", "bottom", "bottom_left", "top_left"],
        "R": ["top", "top_right", "top_left", "bottom_left", "middle_left", "middle_right", "diagonal_bottom_right"],
        "S": ["top", "top_left", "middle_left", "middle_right", "bottom_right", "bottom"],
        "T": ["top", "center_top", "center_bottom"],
        "U": ["top_left", "bottom_left", "bottom", "bottom_right", "top_right"],
        "W": ["top_left", "bottom_left", "top_right", "bottom_right", "diagonal_bottom_left", "diagonal_bottom_right"],
    };

    /** A digit's width, as a share of its height. */
    static readonly WIDTH_RATIO = 0.58;
    /** A segment's thickness, as a share of the height. */
    static readonly THICKNESS_RATIO = 0.115;
    /** The thinnest a segment gets, so small displays stay legible. */
    static readonly MINIMUM_THICKNESS = 1.1;
    /** The space between cells, as a share of the height. */
    static readonly SPACING_RATIO = 0.2;
    /** A colon's cell width, as a share of the height. */
    static readonly COLON_WIDTH_RATIO = 0.26;
    /** A dash's cell width, as a share of the height. */
    static readonly DASH_WIDTH_RATIO = 0.34;
    /** How far the display leans, as a share of its height. */
    static readonly SLANT = 0.08;
    /** The glow's radius in the dark theme, as a share of the height. */
    static readonly GLOW_RADIUS_RATIO = 0.18;
    /** The gap where two segments meet, as a share of the thickness. */
    static readonly GAP_RATIO = 0.3;
    /** The heights of a colon's two dots, as shares of the height. */
    static readonly LIST_COLON_HEIGHTS = [0.32, 0.7];
    /** The period of the colons' blink: lit for one second, dark for the next. */
    static readonly BLINK_PERIOD_MS = 2000;
    /** The class of the drawing. */
    static readonly CLASS_NAME = "rr-segment-display";

    private static readonly SVG_NAMESPACE = "http://www.w3.org/2000/svg";

    private readonly digit_height: number;
    private readonly is_blinking: boolean;

    /**
     * @param options - the digit height and whether the colons blink
     */
    constructor(options: SegmentDisplayOptions) {
        this.digit_height = options.digit_height;
        this.is_blinking = options.is_blinking ?? false;
    }

    /**
     * The width some text takes, without its glow, for lining displays up in columns.
     *
     * @param text - the text
     * @returns the width in CSS pixels
     */
    width_of(text: string): number {
        const list_widths = [...text].map((character: string) => this.cell_width(character));
        const spacing = this.spacing() * Math.max(list_widths.length - 1, 0);
        return list_widths.reduce((total: number, width: number) => total + width, 0)
            + spacing
            + SegmentDisplay.SLANT * this.digit_height;
    }

    /**
     * Draw text as an SVG the size of the display; the glow spills outside it.
     *
     * @param text - digits, the letters the display knows, colons and dashes
     * @returns the drawing
     */
    render(text: string): SVGSVGElement {
        const list_lit: string[] = [];
        const list_unlit: string[] = [];
        const list_lit_strokes: string[] = [];
        const list_unlit_strokes: string[] = [];
        const list_colons: string[] = [];
        let x = 0;
        for (const character of text) {
            if (character === ":") {
                list_colons.push(...this.colon_paths(x));
            } else if (character === "-") {
                list_lit.push(this.horizontal({ from_x: x, to_x: x + this.cell_width("-"), y: this.digit_height / 2, gap: 0 }));
            } else {
                const list_glyph = SegmentDisplay.map_glyph_segments[character] ?? [];
                const is_digit_cell = list_glyph.every((segment: Segment) => SegmentDisplay.LIST_DIGIT_SEGMENTS.includes(segment));
                for (const segment of SegmentDisplay.LIST_SEGMENTS) {
                    const is_in_cell = is_digit_cell
                        ? SegmentDisplay.LIST_DIGIT_SEGMENTS.includes(segment)
                        : segment !== "middle";
                    if (!is_in_cell) {
                        continue;
                    }
                    const is_lit = list_glyph.includes(segment);
                    if (segment.startsWith("diagonal_")) {
                        (is_lit ? list_lit_strokes : list_unlit_strokes).push(this.diagonal(segment, x));
                    } else {
                        (is_lit ? list_lit : list_unlit).push(this.segment_path(segment, x));
                    }
                }
            }
            x += this.cell_width(character) + this.spacing();
        }
        const width = this.width_of(text);
        const svg = document.createElementNS(SegmentDisplay.SVG_NAMESPACE, "svg");
        svg.setAttribute("width", width.toFixed(2));
        svg.setAttribute("height", String(this.digit_height));
        svg.setAttribute("viewBox", `0 0 ${width.toFixed(3)} ${this.digit_height}`);
        svg.setAttribute("class", this.is_blinking ? `${SegmentDisplay.CLASS_NAME} is-blinking` : SegmentDisplay.CLASS_NAME);
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", text);
        svg.style.setProperty("--rr-segment-glow", `${(this.digit_height * SegmentDisplay.GLOW_RADIUS_RATIO).toFixed(2)}px`);
        if (this.is_blinking) {
            svg.style.setProperty("--rr-segment-blink-delay", `${SegmentDisplay.blink_delay_ms(Date.now())}ms`);
        }
        const stroke_width = (this.thickness() * 0.85).toFixed(3);
        svg.append(
            SegmentDisplay.path_element("unlit", [...list_unlit, ...list_colons].join(" ")),
            SegmentDisplay.path_element("unlit stroke", list_unlit_strokes.join(" "), stroke_width),
            SegmentDisplay.path_element("lit", list_lit.join(" ")),
            SegmentDisplay.path_element("lit stroke", list_lit_strokes.join(" "), stroke_width),
            SegmentDisplay.path_element("colons", list_colons.join(" ")),
        );
        return svg;
    }

    /**
     * The delay that starts the colons' blink on an even second of the wall clock.
     *
     * @param now_ms - the time now, in milliseconds since the epoch
     * @returns a negative CSS animation delay, in milliseconds
     */
    static blink_delay_ms(now_ms: number): number {
        return -(now_ms % SegmentDisplay.BLINK_PERIOD_MS);
    }

    private cell_width(character: string): number {
        if (character === ":") {
            return this.digit_height * SegmentDisplay.COLON_WIDTH_RATIO;
        }
        if (character === "-") {
            return this.digit_height * SegmentDisplay.DASH_WIDTH_RATIO;
        }
        return this.digit_height * SegmentDisplay.WIDTH_RATIO;
    }

    private spacing(): number {
        return this.digit_height * SegmentDisplay.SPACING_RATIO;
    }

    private thickness(): number {
        return Math.max(this.digit_height * SegmentDisplay.THICKNESS_RATIO, SegmentDisplay.MINIMUM_THICKNESS);
    }

    private colon_paths(origin_x: number): string[] {
        const size = this.thickness();
        const center_x = origin_x + this.cell_width(":") / 2;
        const radius = size * 0.25;
        return SegmentDisplay.LIST_COLON_HEIGHTS.map((ratio: number) => {
            const left = center_x - size / 2;
            const top = this.digit_height * ratio - size / 2;
            return this.outline([
                { x: left + radius, y: top },
                { x: left + size - radius, y: top },
                { x: left + size, y: top + radius },
                { x: left + size, y: top + size - radius },
                { x: left + size - radius, y: top + size },
                { x: left + radius, y: top + size },
                { x: left, y: top + size - radius },
                { x: left, y: top + radius },
            ]);
        });
    }

    private segment_path(segment: Segment, origin_x: number): string {
        const half = this.thickness() / 2;
        const gap = this.thickness() * SegmentDisplay.GAP_RATIO;
        const left = origin_x + half;
        const right = origin_x + this.cell_width("0") - half;
        const center = origin_x + this.cell_width("0") / 2;
        const top = half;
        const middle = this.digit_height / 2;
        const bottom = this.digit_height - half;
        switch (segment) {
            case "top":
                return this.horizontal({ from_x: left, to_x: right, y: top, gap });
            case "middle":
                return this.horizontal({ from_x: left, to_x: right, y: middle, gap });
            case "middle_left":
                return this.horizontal({ from_x: left, to_x: center, y: middle, gap });
            case "middle_right":
                return this.horizontal({ from_x: center, to_x: right, y: middle, gap });
            case "bottom":
                return this.horizontal({ from_x: left, to_x: right, y: bottom, gap });
            case "top_left":
                return this.vertical({ from_y: top, to_y: middle, x: left, gap });
            case "top_right":
                return this.vertical({ from_y: top, to_y: middle, x: right, gap });
            case "bottom_left":
                return this.vertical({ from_y: middle, to_y: bottom, x: left, gap });
            case "bottom_right":
                return this.vertical({ from_y: middle, to_y: bottom, x: right, gap });
            case "center_top":
                return this.vertical({ from_y: top, to_y: middle, x: center, gap });
            case "center_bottom":
                return this.vertical({ from_y: middle, to_y: bottom, x: center, gap });
            default:
                return this.diagonal(segment, origin_x);
        }
    }

    private diagonal(segment: Segment, origin_x: number): string {
        const half = this.thickness() / 2;
        const left = origin_x + half;
        const right = origin_x + this.cell_width("0") - half;
        const center = origin_x + this.cell_width("0") / 2;
        const top = half;
        const middle = this.digit_height / 2;
        const bottom = this.digit_height - half;
        const start: SegmentPoint = {
            x: segment === "diagonal_top_left" || segment === "diagonal_bottom_left" ? left : right,
            y: segment === "diagonal_top_left" || segment === "diagonal_top_right" ? top : bottom,
        };
        const end: SegmentPoint = { x: center, y: middle };
        const inset = this.thickness() * 1.2;
        const length = Math.hypot(end.x - start.x, end.y - start.y);
        const unit_x = (end.x - start.x) / length;
        const unit_y = (end.y - start.y) / length;
        return this.outline([
            { x: start.x + unit_x * inset, y: start.y + unit_y * inset },
            { x: end.x - unit_x * inset * 0.6, y: end.y - unit_y * inset * 0.6 },
        ], false);
    }

    private horizontal(span: { from_x: number; to_x: number; y: number; gap: number }): string {
        const half = this.thickness() / 2;
        const start = span.from_x + span.gap;
        const end = span.to_x - span.gap;
        return this.outline([
            { x: start, y: span.y },
            { x: start + half, y: span.y - half },
            { x: end - half, y: span.y - half },
            { x: end, y: span.y },
            { x: end - half, y: span.y + half },
            { x: start + half, y: span.y + half },
        ]);
    }

    private vertical(span: { from_y: number; to_y: number; x: number; gap: number }): string {
        const half = this.thickness() / 2;
        const start = span.from_y + span.gap;
        const end = span.to_y - span.gap;
        return this.outline([
            { x: span.x, y: start },
            { x: span.x + half, y: start + half },
            { x: span.x + half, y: end - half },
            { x: span.x, y: end },
            { x: span.x - half, y: end - half },
            { x: span.x - half, y: start + half },
        ]);
    }

    private outline(list_points: SegmentPoint[], is_closed = true): string {
        const lean = SegmentDisplay.SLANT * this.digit_height;
        const list_commands = list_points.map((point: SegmentPoint, index: number) => {
            const x = point.x - SegmentDisplay.SLANT * point.y + lean;
            return `${index === 0 ? "M" : "L"}${x.toFixed(3)} ${point.y.toFixed(3)}`;
        });
        return is_closed ? `${list_commands.join(" ")} Z` : list_commands.join(" ");
    }

    private static path_element(class_name: string, d: string, stroke_width?: string): SVGPathElement {
        const path = document.createElementNS(SegmentDisplay.SVG_NAMESPACE, "path");
        path.setAttribute("class", class_name);
        path.setAttribute("d", d);
        if (stroke_width !== undefined) {
            path.setAttribute("stroke-width", stroke_width);
        }
        return path;
    }
}
