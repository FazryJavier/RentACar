/** Static credits for /kredit; 3D model credits come from /public/credits. */
export type StaticCredit = {
  name: string;
  use: string;
  license: string;
  url: string;
  author?: string;
};

export const STATIC_CREDITS: StaticCredit[] = [
  {
    name: "Lucide",
    use: "Ikon",
    license: "ISC",
    url: "https://lucide.dev/license",
  },
  {
    name: "Plus Jakarta Sans",
    use: "Huruf",
    license: "SIL Open Font License 1.1",
    url: "https://fonts.google.com/specimen/Plus+Jakarta+Sans/license",
  },
  {
    name: "OpenStreetMap",
    use: "Peta dan ubin peta",
    license: "ODbL (data), CC BY-SA 2.0 (ubin)",
    url: "https://www.openstreetmap.org/copyright",
  },
];

/**
 * Sources of the demo car photos (Wikimedia Commons), matching
 * `backend/database/seeders/assets/manifest.json`; a test keeps the two in sync.
 */
export const PHOTO_CREDITS: StaticCredit[] = [
  {
    name: "BMW 3 Series",
    use: "Foto mobil",
    author: "Dinkun Chen",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:BMW_3_SERIES_SEDAN_(G20)_China.jpg",
  },
  {
    name: "Daihatsu Xenia",
    use: "Foto mobil",
    author: "オーバードライブ83",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:2022_Daihatsu_Xenia_1.3_R_W100RG_(20220506).jpg",
  },
  {
    name: "Honda Brio",
    use: "Foto mobil",
    author: "Ethan Llamas",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:Honda_Brio_DD1_1.2_V_Taffeta_White.jpg",
  },
  {
    name: "Honda HR-V",
    use: "Foto mobil",
    author: "Alexander Migl",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:Honda_HR-V_Hybrid_DSC_7131.jpg",
  },
  {
    name: "Mitsubishi Pajero Sport",
    use: "Foto mobil",
    author: "Alexander Migl",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:Mitsubishi_Pajero_Sport_(3rd_generation)_1X7A0409.jpg",
  },
  {
    name: "Mitsubishi Xpander",
    use: "Foto mobil",
    author: "Bahnfrend",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:Mitsubishi_Xpander_Ultimate,_Surabaya,_2025_(01).jpg",
  },
  {
    name: "Suzuki Ertiga",
    use: "Foto mobil",
    author: "Wilzz99",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:2013_Suzuki_Ertiga_1.4_GX_wagon_(ZE81S;_01-20-2019),_South_Tangerang.jpg",
  },
  {
    name: "Toyota Agya",
    use: "Foto mobil",
    author: "オーバードライブ83",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:2017_Toyota_Agya_1.2_G_B101RA_(20190515).jpg",
  },
  {
    name: "Toyota Alphard",
    use: "Foto mobil",
    author: "TTTNIS",
    license: "CC0 1.0",
    url: "https://commons.wikimedia.org/wiki/File:2018-2023_Toyota_Alphard_X.jpg",
  },
  {
    name: "Toyota Avanza",
    use: "Foto mobil",
    author: "オーバードライブ83",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:2022_Toyota_Avanza_1.5_G_Toyota_Safety_Sense_W101RE_(20220403).jpg",
  },
  {
    name: "Toyota Fortuner",
    use: "Foto mobil",
    author: "Ethan Llamas",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:Toyota_Fortuner_LTD_4x2_20221019.jpg",
  },
  {
    name: "Toyota Kijang Innova Zenix",
    use: "Foto mobil",
    author: "Andra Febrian",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:2022_Toyota_Kijang_Innova_Zenix_V_(Indonesia)_front_view.jpg",
  },
  {
    name: "Toyota Fortuner (detail bumper depan)",
    use: "Foto kondisi (potongan)",
    author: "Ethan Llamas",
    license: "CC BY-SA 4.0",
    url: "https://commons.wikimedia.org/wiki/File:Toyota_Fortuner_LTD_4x2_20221019.jpg",
  },
];
