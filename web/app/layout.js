// Fonts are bundled from npm instead of next/font/google so builds never
// depend on reaching Google Fonts (a failed fetch broke a CI build).
import "@fontsource-variable/sora";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata = {
  title: "Pilah Sampah AI",
  description:
    "Foto sampah, AI mengenali 8 kategori material langsung di browser dan memberi tahu ke tempat sampah mana harus dibuang.",
  icons: { icon: "/icon.svg" },
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#0f1a14" };

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
