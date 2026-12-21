/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      screens: {
        "xxs-b": "339px",
        "xs-b": "576px",
        "md-b": "768px",
        "lg-b": "992px",
        "xl-b": "1200px",
        "2xl-b": "1400px",

        //old max width
        // "sm": { max: "640px" }, // max width
        // "md": { max: "768px" }, // max width
        // "lg": { max: "1024px" }, // max width
        // "xl": { max: "1280px" },
        // "2xl": { max: "1536px" },
        // "3xl": { max: "1920px" },
        // "4xl": { max: "2560px" },

        // // max width
        //  "mxs-b": { max: "575px" },
        //  "mmd-b": { max: "767px" },
        //  "mlg-b": { max: "991px" },
      },
      // FreelySlah palette, taken from the logo (pine ink + lime highlighter). Values live in market.css
      // as RGB channels so opacity modifiers work: bg-fs-brand/10.
      colors: {
        "fs-ink": "rgb(var(--ink-rgb) / <alpha-value>)",
        "fs-brand": "rgb(var(--brand-rgb) / <alpha-value>)",
        "fs-brand-deep": "rgb(var(--brand-deep-rgb) / <alpha-value>)",
        "fs-muted": "rgb(var(--muted-rgb) / <alpha-value>)",
        "fs-line": "rgb(var(--line-rgb) / <alpha-value>)",
        "fs-line-strong": "rgb(var(--line-strong-rgb) / <alpha-value>)",
        "fs-wash": "rgb(var(--wash-rgb) / <alpha-value>)",
        "fs-paper": "rgb(var(--paper-rgb) / <alpha-value>)",
        "fs-lime": "rgb(var(--lime-rgb) / <alpha-value>)",
        "fs-amber": "rgb(var(--amber-rgb) / <alpha-value>)",
        "fs-amber-ink": "rgb(var(--amber-ink-rgb) / <alpha-value>)",
        "fs-amber-wash": "rgb(var(--amber-wash-rgb) / <alpha-value>)",
        "fs-amber-line": "rgb(var(--amber-line-rgb) / <alpha-value>)",
        "fs-late": "rgb(var(--late-rgb) / <alpha-value>)",
        "fs-late-deep": "rgb(var(--late-deep-rgb) / <alpha-value>)",
      },
      color: {
        primaryColor: "#0067FF",
        yellowColor: "#FEB60D",
        purpleColor: "#9771FF",
        irisBlueColor: "#01B5C5",
        headingColor: "#181A1E",
        textColor: "#4E545F",
      },

      // boxShadow: {
      //   panelShadow: "rgba(17, 12, 46, 0.15) 0px 48px 100px 0px",
      // },

      boxShadow: {
        sh: "0 0 0 0.25rem rgb(13 110 253 / 25%)",
        input: "0 1px 2px 0 #1018280d",
        "md-custom": "0px 6px 15px rgba(64, 79, 104, 0.05)",
        sdp: "0 6px 15px rgb(64 79 104 / 5%)",
        na: "0 6px 15px rgb(26 26 26 / 19%)",
      },
      boxshadow: {
        bshadow:
          "inset 0 0 0 0px #fff, inset 0 0 0 1px rgb(209 213 219 / 1), 0 0 #000",
      },
      minHeight: {
        "minus-72": "calc(100vh - 72px)",
      },
    },
  },
  /*  plugins: [
    require("daisyui"),
    {
      daisyui: {
        themes: ["light"], // Add your desired themes here
      },
    },
  ],*/
};
