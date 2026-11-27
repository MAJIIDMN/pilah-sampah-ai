// Fonts are bundled from npm instead of next/font/google so builds never
// depend on reaching Google Fonts (a failed fetch broke a CI build).
import "@fontsource-variable/lexend";
import "./globals.css";

export const metadata = {
  title: "Pilah Sampah AI",
  description:
    "Foto sampah, AI mengenali 8 kategori material langsung di browser dan memberi tahu ke tempat sampah mana harus dibuang.",
  icons: { icon: "/icon.svg" },
};

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#2e6b3f" };

// Applies a saved light/dark choice before first paint so the page never flashes the wrong theme.
const themeInit = `try{var t=localStorage.getItem("pilah-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
