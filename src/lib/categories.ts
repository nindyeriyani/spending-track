import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
    faBolt, faBook, faBox, faBriefcase, faBriefcaseMedical, faCar, faCartShopping, faFilm, faGamepad, faGasPump,
    faGift, faGraduationCap, faHandHoldingHeart, faHeartPulse, faHouse, faKaaba, faMobileScreen, faMoneyBillWave,
    faMotorcycle, faPiggyBank, faPlane, faPumpSoap, faSackDollar, faScrewdriverWrench, faShirt, faStar, faUsers,
    faUtensils, faWallet, faWifi,
} from "@fortawesome/free-solid-svg-icons";

// Ikon kategori. Dokumen kategori menyimpan `iconName`-nya (mis. "utensils"); kategori bawaan ada di ./seed.ts.

export const CATEGORY_ICONS: readonly IconDefinition[] = [
    faUtensils, faMotorcycle, faCar, faGasPump, faHouse, faBolt, faMobileScreen, faWifi, faCartShopping, faPumpSoap,
    faShirt, faFilm, faGamepad, faGift, faBook, faGraduationCap, faHeartPulse, faHandHoldingHeart, faUsers, faKaaba,
    faPlane, faScrewdriverWrench, faBriefcaseMedical, faPiggyBank, faWallet, faSackDollar, faMoneyBillWave, faBriefcase,
    faStar, faBox,
];

export const DEFAULT_CATEGORY_ICON = faWallet.iconName;

const ICONS_BY_NAME = new Map<string, IconDefinition>(CATEGORY_ICONS.map((icon) => [icon.iconName, icon]));

// Nama yang tidak dikenal memakai ikon default
export function iconByName(name: string | undefined): IconDefinition {
    return (name && ICONS_BY_NAME.get(name)) || faWallet;
}
