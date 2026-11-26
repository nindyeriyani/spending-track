import { describe, expect, it } from "vitest";
import { faUtensils, faWallet } from "@fortawesome/free-solid-svg-icons";
import { iconByName } from "./categories";

describe("iconByName", () => {
    it("memakai ikon default untuk nama yang tidak dikenal", () => {
        expect(iconByName("utensils")).toBe(faUtensils);
        expect(iconByName("🍔")).toBe(faWallet);
        expect(iconByName(undefined)).toBe(faWallet);
    });
});
