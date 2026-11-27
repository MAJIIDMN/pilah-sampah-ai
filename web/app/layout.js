import { Sora, Inter } from "next/font/google";
import "./globals.css";

const display = Sora({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-display" });
const text = Inter({ subsets: ["latin"], variable: "--font-text" });

export const metadata = {
  title: "Pilah Sampah AI",
  description:
    "Foto sampah, AI mengenali 8 kategori material langsung di browser dan memberi tahu ke tempat sampah mana harus dibuang.",
  icons: { icon: "/icon.svg" },
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#0f1a14" };

export default function RootLayout({ children }) {
  return (
    <html lang="id" className={`${display.variable} ${text.variable}`}>
      <body>{children}</body>
    </html>
  );
}
