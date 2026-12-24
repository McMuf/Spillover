import account from "../assets/art/account.webp";
import cpi from "../assets/art/cpi.webp";
import cpiSmall from "../assets/art/cpi-s.webp";
import fed from "../assets/art/fed.webp";
import fedSmall from "../assets/art/fed-s.webp";
import jobs from "../assets/art/jobs.webp";
import jobsSmall from "../assets/art/jobs-s.webp";
import method from "../assets/art/method.webp";
import news from "../assets/art/news.webp";
import river from "../assets/art/river-detail.webp";

/**
 * The site's pictures: old prints about money, prices, work, signals and water, all out of copyright. Each
 * is cut by the same wave as the basin, dry paper above and ink below. They are decoration: no picture
 * carries a number or a result, so none is read out. web/scripts/art.py makes them from the scans.
 */
export interface Art {
  src: string;
  small?: string;
  /** What it is, for the line under it. */
  caption: string;
  /** Who made it and where the scan is, for the credits on the How it works page. */
  credit: string;
  source: string;
}

export const ART = {
  river: {
    src: river,
    caption: "Old courses of the Mississippi, mapped in 1944",
    credit: "Harold N. Fisk, Ancient Courses: Mississippi River Meander Belt, plate 22, sheet 7. US Army Corps of Engineers, 1944",
    source: "https://commons.wikimedia.org/wiki/File:Ancient_Courses_Mississippi_River_Meander_Belt,_Plate_22_Sheet_07.jpg",
  },
  fed: {
    src: fed,
    small: fedSmall,
    caption: "The coining press in the Tower of London, about 1750",
    credit: "The Coining press in the Tower. Engraving, about 1740 to 1760. Wellcome Collection",
    source: "https://wellcomecollection.org/works/jr6wsm3e",
  },
  cpi: {
    src: cpi,
    small: cpiSmall,
    caption: "The price of wheat against wages, charted in 1821",
    credit: "William Playfair, chart of the price of wheat and the wages of labour, 1821. Wikimedia Commons",
    source: "https://commons.wikimedia.org/wiki/File:Playfair_WheatandLabour.gif",
  },
  jobs: {
    src: jobs,
    small: jobsSmall,
    caption: "A pin factory, from Diderot's Encyclopédie",
    credit: "Épinglier, plate 3, from the Encyclopédie of Diderot and d'Alembert, 18th century. Wikimedia Commons",
    source: "https://commons.wikimedia.org/wiki/File:Encyclopedie_volume_3-058.jpg",
  },
  news: {
    src: news,
    caption: "Magnetism, engraved by John Emslie in 1850",
    credit: "John Emslie, Magnetism. Engraving, published by James Reynolds, London, 1850. Wellcome Collection",
    source: "https://wellcomecollection.org/works/z4jrzvep",
  },
  method: {
    src: method,
    caption: "A wheel for raising water, engraved by Andrew Bell",
    credit: "Andrew Bell, a wheel for raising water at Blair Drummond, Perthshire. Engraving. Wellcome Collection",
    source: "https://wellcomecollection.org/works/y9mby8hg",
  },
  account: {
    src: account,
    caption: "Hand signs, 1644. Suffragor: I vote for it. Respuo: I reject it",
    credit: "Plate of hand gestures from John Bulwer, Chirologia, or the Naturall Language of the Hand. London, 1644. Wellcome Collection",
    source: "https://wellcomecollection.org/works/vupz3cvb",
  },
} satisfies Record<string, Art>;

export type ArtName = keyof typeof ART;

/** The picture for a kind of report, where there is one. */
export const reportArt = (report: string): ArtName | null => (report === "fed" || report === "cpi" || report === "jobs" ? report : null);
