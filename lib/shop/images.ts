// Nino (N2): product photos in public/shop/<id>.jpg, from Unsplash
// (free under the Unsplash License, https://unsplash.com/license). Credit is
// not required by the license but shown on the product page anyway.
// Every catalog product has a photo; one without an entry keeps its emoji icon.

export interface ProductImage {
  src: string;
  photographer: string;
  /** The photo's Unsplash page. */
  source: string;
}

const unsplash = (id: string, photographer: string, slug: string): ProductImage => ({
  src: `/shop/${id}.jpg`,
  photographer,
  source: `https://unsplash.com/photos/${slug}`,
});

const IMAGES: Record<string, ProductImage> = {
  "airpods-4": unsplash("airpods-4", "Andres Jasso", "6hQB-U2nWG8"),
  "airpods-pro-2": unsplash("airpods-pro-2", "John M. Smit", "Mc5EwlPC3zA"),
  "galaxy-buds-3": unsplash("galaxy-buds-3", "Sanju Pandita", "WCi5BKj-59k"),
  "kindle-paperwhite": unsplash("kindle-paperwhite", "Far Chinberdiev", "BBKr7x7rgK0"),
  "iphone-15": unsplash("iphone-15", "Igor Omilaev", "3EYu6B86yWk"),
  "ps5-slim": unsplash("ps5-slim", "Nik", "ads33nL7V4k"),
  "lego-classic-box": unsplash("lego-classic-box", "Xavi Cabrera", "kn-UmDZQDjM"),
  "dyson-v8": unsplash("dyson-v8", "Andrey Matveev", "DOTDOT27x_4"),
  "sony-wh-1000xm5": unsplash("sony-wh-1000xm5", "YearOne", "oplCWB9A0bI"),
  "jbl-flip-6": unsplash("jbl-flip-6", "Nejc Soklič", "g5Y5kjOwGwQ"),
  "iphone-14-refurb": unsplash("iphone-14-refurb", "Igor Omilaev", "lDWTfYhZ85w"),
  "galaxy-a55": unsplash("galaxy-a55", "Evgeny Opanasenko", "H8-mb0OBx6s"),
  "redmi-note-13": unsplash("redmi-note-13", "Amanz", "dEczYX6WbJU"),
  "anker-powercore-10k": unsplash("anker-powercore-10k", "Andrey Matveev", "7JbgHNq4h4k"),
  "apple-20w-charger": unsplash("apple-20w-charger", "Markus Winkler", "9QTFMkh-ezM"),
  "macbook-air-m2": unsplash("macbook-air-m2", "Howard Bouchevereau", "RSCirJ70NDM"),
  "ideapad-slim-3": unsplash("ideapad-slim-3", "Erick Cerritos", "i5UV2HpITYA"),
  "mx-master-3s": unsplash("mx-master-3s", "Yasin Hasan", "RwLX8q5Y2qQ"),
  "logitech-k380": unsplash("logitech-k380", "Solomon S Somar", "IU6i-trLi1E"),
  "samsung-monitor-27": unsplash("samsung-monitor-27", "Mediamodifier", "9ixBVUCo6NU"),
  "apple-watch-se": unsplash("apple-watch-se", "Daniel Korpai", "hbTKIbuMmBI"),
  "galaxy-watch-6-used": unsplash("galaxy-watch-6-used", "Emiliano Cicero", "OKZqs-Vseko"),
  "ipad-10": unsplash("ipad-10", "Howard Bouchevereau", "RVHtHpedipQ"),
  "philips-airfryer": unsplash("philips-airfryer", "Paras Kapoor", "yCsS66_HTEE"),
  "tefal-kettle": unsplash("tefal-kettle", "Charlie Firth", "NTa2s1hgqSc"),
  "delonghi-coffee": unsplash("delonghi-coffee", "Declan Cronin", "0aVDGglPI3U"),
  "switch-oled": unsplash("switch-oled", "Yasin Hasan", "PU1uYnZrAL0"),
  "xbox-controller": unsplash("xbox-controller", "Kamil Switalski", "SuPAbuuK7f4"),
  "lego-technic-car": unsplash("lego-technic-car", "Arseny Togulev", "hYj2uB6rN6I"),
  "rubiks-cube": unsplash("rubiks-cube", "Olav Ahrens Røtne", "MAEbdaFe4ps"),
  "monopoly": unsplash("monopoly", "William Warby", "EfGa85RIkTE"),
  "catan": unsplash("catan", "Zoshua Colah", "2RXRfnnbelQ"),
  "polaroid-go": unsplash("polaroid-go", "Yoann Siloine", "beYOfeTV5Zo"),
  "instax-mini-12": unsplash("instax-mini-12", "Mae Mu", "_-E_2D-wgjg"),
  "dji-mini-2-se": unsplash("dji-mini-2-se", "Karl Greif", "H5IXIH254AU"),
  "xiaomi-scooter-refurb": unsplash("xiaomi-scooter-refurb", "Martin Katler", "r9gEejXAU3Y"),
  "yoga-mat": unsplash("yoga-mat", "Tuaans", "YmaOkRjoBVc"),
  "adidas-football": unsplash("adidas-football", "Peter Glaser", "qWs_Wa1JrKM"),
  "ukulele": unsplash("ukulele", "Yucel M", "5HltXT-6Vgw"),
  "puzzle-1000": unsplash("puzzle-1000", "Jonny Gios", "SqjhKY9877M"),
  "hot-wheels-track": unsplash("hot-wheels-track", "Girl with red hat", "Xxg-r574pLE"),
  "karaoke-mic": unsplash("karaoke-mic", "DESIGNECOLOGIST", "hvgd0ygXuQQ"),
  "alias-party": unsplash("alias-party", "Parinaz Mirhosseini", "3M7d8eJFkgM"),
};

export function productImage(productId: string): ProductImage | null {
  return IMAGES[productId] ?? null;
}
