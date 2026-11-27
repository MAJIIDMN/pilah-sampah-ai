// Bin colours follow the common Indonesian convention (Permen PU 03/2013):
// hijau = organik, kuning = anorganik, biru = kertas, merah = B3.
export const BINS = {
  organik: { name: "Organik", color: "var(--bin-green)" },
  anorganik: { name: "Anorganik daur ulang", color: "var(--bin-yellow)" },
  kertas: { name: "Kertas", color: "var(--bin-blue)" },
  b3: { name: "B3 / e-waste", color: "var(--bin-red)" },
  guna: { name: "Guna ulang", color: "var(--bin-grey)" },
};

export const CATS = {
  cardboard: {
    id: "Kardus",
    bin: "kertas",
    tip: "Lipat dan ratakan, jaga tetap kering. Kardus basah atau berminyak turun nilainya di bank sampah.",
  },
  electronic: {
    id: "Elektronik",
    bin: "b3",
    tip: "Jangan masuk tempat sampah biasa. Baterai dan papan sirkuit mengandung logam berat; serahkan ke dropbox e-waste atau pengepul resmi.",
  },
  foodwaste: {
    id: "Sisa makanan",
    bin: "organik",
    tip: "Pisahkan dari plastik pembungkus. Cocok untuk kompos, lubang biopori, atau pakan maggot BSF.",
  },
  glass: {
    id: "Kaca",
    bin: "anorganik",
    tip: "Bungkus pecahan dan beri tanda agar petugas tidak terluka. Botol utuh bisa disetor ke bank sampah.",
  },
  metal: {
    id: "Logam",
    bin: "anorganik",
    tip: "Bilas kaleng lalu pipihkan. Logam termasuk material dengan harga terbaik di bank sampah.",
  },
  paper: {
    id: "Kertas",
    bin: "kertas",
    tip: "Pisahkan dari kardus dan jaga kering. Kertas berlapis plastik atau minyak masuk residu.",
  },
  plastic: {
    id: "Plastik",
    bin: "anorganik",
    tip: "Bilas dan keringkan. Botol PET (kode 1) dan HDPE (kode 2) paling mudah didaur ulang; kemasan saset biasanya residu.",
  },
  textile: {
    id: "Tekstil",
    bin: "guna",
    tip: "Pakaian layak pakai bisa didonasikan; kain rusak bisa jadi lap atau disetor ke pengolah tekstil.",
  },
};

export const ORDER = ["cardboard", "electronic", "foodwaste", "glass", "metal", "paper", "plastic", "textile"];
