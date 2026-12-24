import home from "../assets/art/home.webp";
import homeTall from "../assets/art/home-tall.webp";
import browse from "../assets/art/browse.webp";
import browseTall from "../assets/art/browse-tall.webp";
import news from "../assets/art/news.webp";
import newsTall from "../assets/art/news-tall.webp";
import method from "../assets/art/method.webp";
import methodTall from "../assets/art/method-tall.webp";
import account from "../assets/art/account.webp";
import accountTall from "../assets/art/account-tall.webp";
import submit from "../assets/art/submit.webp";
import submitTall from "../assets/art/submit-tall.webp";
import privacy from "../assets/art/privacy.webp";
import privacyTall from "../assets/art/privacy-tall.webp";
import community from "../assets/art/community.webp";
import communityTall from "../assets/art/community-tall.webp";
import compare from "../assets/art/compare.webp";
import compareTall from "../assets/art/compare-tall.webp";
import questions from "../assets/art/questions.webp";
import questionsTall from "../assets/art/questions-tall.webp";
import fed from "../assets/art/fed.webp";
import fedTall from "../assets/art/fed-tall.webp";
import cpi from "../assets/art/cpi.webp";
import cpiTall from "../assets/art/cpi-tall.webp";
import jobs from "../assets/art/jobs.webp";
import jobsTall from "../assets/art/jobs-tall.webp";

/**
 * The site's pictures. Each is two sheets joined at a torn seam with one old print carried across both: the
 * news on one side, what came after on the other. All are out of copyright and recoloured here. They are
 * decoration: no picture carries a number or a result, so none is read out. web/scripts/art.py makes them.
 */
export interface Art {
  src: string;
  /** For phones: torn across, ending in the plain colour of the sheet. */
  tall: string;
  /** The quiet sheet that words are printed on, and the bright one beside it. */
  sheet: string;
  glow: string;
  /** Who made it and where the scan is, for the credits on the How it works page. */
  credits: { by: string; source: string }[];
}

export const ART = {
  home: {
    src: home,
    tall: homeTall,
    sheet: "#080808",
    glow: "#e0702c",
    credits: [
      { by: "John Russell, The moon, viewed in oblique sunlight. Stipple engraving, 1806. Wellcome Collection", source: "https://wellcomecollection.org/works/vzwdqcpe" },
      { by: "Étienne Léopold Trouvelot, solar flares seen in 1872, from a German encyclopedia plate. Wikimedia Commons", source: "https://commons.wikimedia.org/wiki/File:Trouvelot_Sonne_III.jpg" },
    ],
  },
  browse: {
    src: browse,
    tall: browseTall,
    sheet: "#16352a",
    glow: "#dba65c",
    credits: [
      { by: "Anna Atkins, Ferns. Specimen of Cyanotype, 1840s. National Gallery of Art, Washington", source: "https://commons.wikimedia.org/wiki/File:Anna_Atkins,_Ferns._Specimen_of_Cyanotype,_1840s,_NGA_136477.jpg" },
    ],
  },
  news: {
    src: news,
    tall: newsTall,
    sheet: "#6f2818",
    glow: "#e9b949",
    credits: [
      { by: "Broadside on the great comet of 1577. Woodcut. Wikimedia Commons", source: "https://commons.wikimedia.org/wiki/File:Von_einem_Schrecklichen_vnd_Wunderbarlichen_Cometen_so_sich_den_Dienstag_nach_Martini_dieses_lauffenden_M._D._Lxxvij._Jahrs_am_Himmel_erzeiget_hat.png" },
    ],
  },
  method: {
    src: method,
    tall: methodTall,
    sheet: "#1d3138",
    glow: "#c4523a",
    credits: [
      { by: "After Sir John Ross, a suggested explanation of the Aurora Borealis. Lithograph. Wellcome Collection", source: "https://wellcomecollection.org/works/dt2h5pp3" },
    ],
  },
  account: {
    src: account,
    tall: accountTall,
    sheet: "#6e4520",
    glow: "#ece0c6",
    credits: [
      { by: "Plate of hand gestures from John Bulwer, Chirologia, or the Naturall Language of the Hand. London, 1644. Wellcome Collection", source: "https://wellcomecollection.org/works/vupz3cvb" },
    ],
  },
  submit: {
    src: submit,
    tall: submitTall,
    sheet: "#23343f",
    glow: "#a9c3c4",
    credits: [
      { by: "Albrecht Dürer, Melencolia I (part). Engraving, 1514. Cleveland Museum of Art", source: "https://clevelandart.org/art/1926.211" },
    ],
  },
  privacy: {
    src: privacy,
    tall: privacyTall,
    sheet: "#1a3a2f",
    glow: "#d5d9bf",
    credits: [
      { by: "A Russian padlock and key. Wood engraving. Wellcome Collection", source: "https://wellcomecollection.org/works/s8yb9bt9" },
    ],
  },
  community: {
    src: community,
    tall: communityTall,
    sheet: "#3c2a1e",
    glow: "#dd8f5c",
    credits: [
      { by: "The eclipse station in the Nicobar Islands, April 1875. Wood engraving. Wellcome Collection", source: "https://wellcomecollection.org/works/pku8ubcf" },
    ],
  },
  compare: {
    src: compare,
    tall: compareTall,
    sheet: "#17343a",
    glow: "#e3bd85",
    credits: [
      { by: "Diagram of the Comet of 1858, by J. R. Hind and R. Farley. Royal Museums Greenwich", source: "https://commons.wikimedia.org/wiki/File:Diagram_of_the_Comet_of_1858_Discovered_by_Donati,_June_2nd._RMG_PT4028.png" },
    ],
  },
  questions: {
    src: questions,
    tall: questionsTall,
    sheet: "#132c3a",
    glow: "#f3d592",
    credits: [
      { by: "H. Merke after Serres, The lighthouse of Genoa at night. Aquatint, 1800. Wellcome Collection", source: "https://wellcomecollection.org/works/qubetrps" },
    ],
  },
  fed: {
    src: fed,
    tall: fedTall,
    sheet: "#1b3240",
    glow: "#a7c4c6",
    credits: [
      { by: "The Coining press in the Tower. Engraving, about 1740 to 1760. Wellcome Collection", source: "https://wellcomecollection.org/works/jr6wsm3e" },
    ],
  },
  cpi: {
    src: cpi,
    tall: cpiTall,
    sheet: "#74301c",
    glow: "#efd189",
    credits: [
      { by: "William Playfair, chart of the price of wheat and the wages of labour, 1821. Wikimedia Commons", source: "https://commons.wikimedia.org/wiki/File:Playfair_WheatandLabour.gif" },
    ],
  },
  jobs: {
    src: jobs,
    tall: jobsTall,
    sheet: "#24392b",
    glow: "#c2cda0",
    credits: [
      { by: "Épinglier, plate 3, from the Encyclopédie of Diderot and d'Alembert, 18th century. Wikimedia Commons", source: "https://commons.wikimedia.org/wiki/File:Encyclopedie_volume_3-058.jpg" },
    ],
  },
} satisfies Record<string, Art>;

export type ArtName = keyof typeof ART;

/** The picture for a kind of report, or for a claim's or story's kind of event. */
const EVENT: Record<string, ArtName> = { FOMC_DECISION: "fed", CPI_RELEASE: "cpi", JOBS_REPORT: "jobs" };
export const reportArt = (report: string): ArtName => (report === "fed" || report === "cpi" || report === "jobs" ? report : "compare");
export const eventArt = (type: string): ArtName => EVENT[type] ?? "news";
