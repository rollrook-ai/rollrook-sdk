import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MockHost } from "../src/mock/index.js";

const STREAM = new MediaStream();

function install_devices(): MediaStreamConstraints[] {
    const list_requests: MediaStreamConstraints[] = [];
    Object.defineProperty(navigator, "mediaDevices", {
        configurable: true,
        value: {
            getUserMedia: async (constraints?: MediaStreamConstraints): Promise<MediaStream> => {
                list_requests.push(constraints ?? {});
                return STREAM;
            },
        },
    });
    return list_requests;
}

describe("the mock host's camera", () => {
    let host: MockHost | undefined;
    let list_requests: MediaStreamConstraints[] = [];

    beforeEach(() => {
        list_requests = install_devices();
    });

    afterEach(() => {
        host?.uninstall();
        host = undefined;
        Reflect.deleteProperty(navigator, "mediaDevices");
    });

    it("gives the camera to a plugin granted camera", async () => {
        host = MockHost.install({ list_permissions: ["camera"], show_toolbar: false });
        await expect(navigator.mediaDevices.getUserMedia({ video: true })).resolves.toBe(STREAM);
        expect(list_requests).toEqual([{ video: true }]);
    });

    it("refuses the camera without the permission", async () => {
        host = MockHost.install({ list_permissions: ["raven"], show_toolbar: false });
        await expect(navigator.mediaDevices.getUserMedia({ video: true })).rejects.toMatchObject({ name: "NotAllowedError" });
        expect(list_requests).toEqual([]);
    });

    it("never gives the microphone", async () => {
        host = MockHost.install({ list_permissions: ["camera"], show_toolbar: false });
        await expect(navigator.mediaDevices.getUserMedia({ video: true, audio: true })).rejects.toMatchObject({ name: "NotAllowedError" });
        expect(list_requests).toEqual([]);
    });

    it("hands getUserMedia back when uninstalled", async () => {
        MockHost.install({ list_permissions: [], show_toolbar: false })?.uninstall();
        await expect(navigator.mediaDevices.getUserMedia({ video: true })).resolves.toBe(STREAM);
    });
});
