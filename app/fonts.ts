import localFont from "next/font/local";

// The design's type: Google Sans for Latin, Mersad for Georgian, Sonata No5 for the wordmark.
const googleSans = localFont({
  src: [
    { path: "./fonts/google-sans-400.ttf", weight: "400" },
    { path: "./fonts/google-sans-500.ttf", weight: "500" },
    { path: "./fonts/google-sans-700.ttf", weight: "700" },
  ],
  variable: "--font-gsans",
  display: "swap",
});
const mersad = localFont({ src: "./fonts/mersad.otf", variable: "--font-mersad", display: "swap" });
const sonata = localFont({ src: "./fonts/sonata-no5.otf", variable: "--font-sonata", display: "swap" });

/** Put on the root element of a wallet or sign-in page, with `wallet-font`. */
export const walletFontVars = `${googleSans.variable} ${mersad.variable} ${sonata.variable}`;
