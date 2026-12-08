<?php

namespace Database\Seeders\Demo;

use App\Enums\ConditionArea;
use App\Enums\ConditionSeverity;
use App\Enums\FuelType;
use App\Enums\Transmission;

/**
 * Fixed, fictional demo content: branches, car models and units, condition markers and
 * testimonials. Addresses and phone numbers are made up; coordinates are city centres.
 */
final class DemoCatalog
{
    /** @var array<string, array{name: string, city: string, address: string, phone: string, opening_time: string, closing_time: string, latitude: float, longitude: float, plate: string}> */
    public const BRANCHES = [
        'jakarta' => [
            'name' => 'RentACar Jakarta Selatan', 'city' => 'Jakarta Selatan',
            'address' => 'Jl. Contoh Raya No. 12, Kebayoran Baru', 'phone' => '0215550101',
            'opening_time' => '07:00', 'closing_time' => '21:00', 'latitude' => -6.244200, 'longitude' => 106.800700, 'plate' => 'B',
        ],
        'bandung' => [
            'name' => 'RentACar Bandung', 'city' => 'Bandung',
            'address' => 'Jl. Contoh Merdeka No. 8, Sumur Bandung', 'phone' => '0225550202',
            'opening_time' => '07:00', 'closing_time' => '20:00', 'latitude' => -6.914700, 'longitude' => 107.609800, 'plate' => 'D',
        ],
        'surabaya' => [
            'name' => 'RentACar Surabaya', 'city' => 'Surabaya',
            'address' => 'Jl. Contoh Pemuda No. 21, Genteng', 'phone' => '0315550303',
            'opening_time' => '08:00', 'closing_time' => '21:00', 'latitude' => -7.265700, 'longitude' => 112.752100, 'plate' => 'L',
        ],
    ];

    /**
     * Car models, keyed by the asset `car` key in the manifest.
     *
     * @var array<string, array{brand: string, category: string, model_name: string, transmission: Transmission, fuel: FuelType, seats: int, luggage: int, daily_price: int, deposit: int, features: list<string>, description: string}>
     */
    public const MODELS = [
        'toyota-agya' => [
            'brand' => 'toyota', 'category' => 'ekonomi', 'model_name' => 'Agya', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Gasoline, 'seats' => 5, 'luggage' => 2, 'daily_price' => 300_000, 'deposit' => 300_000,
            'features' => ['AC', 'Audio Bluetooth', 'USB'],
            'description' => 'Hatchback irit untuk keperluan harian dan perjalanan dalam kota.',
        ],
        'daihatsu-xenia' => [
            'brand' => 'daihatsu', 'category' => 'ekonomi', 'model_name' => 'Xenia', 'transmission' => Transmission::Manual,
            'fuel' => FuelType::Gasoline, 'seats' => 7, 'luggage' => 2, 'daily_price' => 380_000, 'deposit' => 300_000,
            'features' => ['AC Double Blower', 'Audio', 'USB'],
            'description' => 'MPV hemat tujuh kursi untuk keluarga dengan anggaran terbatas.',
        ],
        'honda-brio' => [
            'brand' => 'honda', 'category' => 'city-car', 'model_name' => 'Brio', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Gasoline, 'seats' => 5, 'luggage' => 2, 'daily_price' => 350_000, 'deposit' => 300_000,
            'features' => ['AC', 'Layar sentuh', 'Kamera mundur'],
            'description' => 'City car lincah yang mudah diparkir di jalan kota yang padat.',
        ],
        'toyota-avanza' => [
            'brand' => 'toyota', 'category' => 'mpv', 'model_name' => 'Avanza', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Gasoline, 'seats' => 7, 'luggage' => 3, 'daily_price' => 450_000, 'deposit' => 500_000,
            'features' => ['AC Double Blower', 'Audio Bluetooth', 'Kamera mundur'],
            'description' => 'MPV keluarga populer dengan kabin lega untuk tujuh penumpang.',
        ],
        'suzuki-ertiga' => [
            'brand' => 'suzuki', 'category' => 'mpv', 'model_name' => 'Ertiga', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Gasoline, 'seats' => 7, 'luggage' => 3, 'daily_price' => 420_000, 'deposit' => 500_000,
            'features' => ['AC Double Blower', 'Audio', 'Sensor parkir'],
            'description' => 'MPV nyaman dengan bagasi fleksibel untuk perjalanan keluarga.',
        ],
        'mitsubishi-xpander' => [
            'brand' => 'mitsubishi', 'category' => 'mpv', 'model_name' => 'Xpander', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Gasoline, 'seats' => 7, 'luggage' => 3, 'daily_price' => 500_000, 'deposit' => 500_000,
            'features' => ['AC Double Blower', 'Layar sentuh', 'Cruise control'],
            'description' => 'MPV dengan ground clearance tinggi, cocok untuk jalan luar kota.',
        ],
        'toyota-innova-zenix' => [
            'brand' => 'toyota', 'category' => 'mpv', 'model_name' => 'Kijang Innova Zenix', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Gasoline, 'seats' => 7, 'luggage' => 4, 'daily_price' => 750_000, 'deposit' => 1_000_000,
            'features' => ['AC Digital', 'Captain seat', 'Kamera 360°'],
            'description' => 'MPV premium dengan captain seat untuk perjalanan bisnis atau keluarga.',
        ],
        'toyota-fortuner' => [
            'brand' => 'toyota', 'category' => 'suv', 'model_name' => 'Fortuner', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Diesel, 'seats' => 7, 'luggage' => 3, 'daily_price' => 1_100_000, 'deposit' => 1_000_000,
            'features' => ['4x2', 'AC Digital', 'Kamera mundur', 'Cruise control'],
            'description' => 'SUV diesel bertenaga untuk perjalanan jauh dan medan bervariasi.',
        ],
        'mitsubishi-pajero-sport' => [
            'brand' => 'mitsubishi', 'category' => 'suv', 'model_name' => 'Pajero Sport', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Diesel, 'seats' => 7, 'luggage' => 3, 'daily_price' => 1_050_000, 'deposit' => 1_000_000,
            'features' => ['AC Digital', 'Kamera 360°', 'Paddle shift'],
            'description' => 'SUV tangguh dengan kabin nyaman untuk tujuh penumpang.',
        ],
        'honda-hr-v' => [
            'brand' => 'honda', 'category' => 'suv', 'model_name' => 'HR-V', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Gasoline, 'seats' => 5, 'luggage' => 3, 'daily_price' => 650_000, 'deposit' => 500_000,
            'features' => ['AC Digital', 'Honda Sensing', 'Apple CarPlay'],
            'description' => 'Crossover modern dengan fitur keselamatan lengkap.',
        ],
        'toyota-alphard' => [
            'brand' => 'toyota', 'category' => 'mewah', 'model_name' => 'Alphard', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Gasoline, 'seats' => 7, 'luggage' => 4, 'daily_price' => 2_500_000, 'deposit' => 2_000_000,
            'features' => ['Captain seat elektrik', 'AC tiga zona', 'Pintu geser elektrik'],
            'description' => 'MPV mewah untuk tamu penting, pernikahan, atau perjalanan eksekutif.',
        ],
        'bmw-3-series' => [
            'brand' => 'bmw', 'category' => 'mewah', 'model_name' => '320i', 'transmission' => Transmission::Automatic,
            'fuel' => FuelType::Gasoline, 'seats' => 5, 'luggage' => 3, 'daily_price' => 2_000_000, 'deposit' => 2_000_000,
            'features' => ['Kursi kulit', 'AC tiga zona', 'Navigasi'],
            'description' => 'Sedan premium dengan pengendalian sporty dan kabin elegan.',
        ],
    ];

    /**
     * Units in each branch. `model3d` marks the cars that get a 3D model; `maintenance` the one car
     * under maintenance. Keys are stable references used by the booking and condition lists.
     *
     * @var array<string, array{branch: string, model: string, year: int, color: string, odometer: int, model3d?: bool, maintenance?: bool}>
     */
    public const CARS = [
        'jkt-agya' => ['branch' => 'jakarta', 'model' => 'toyota-agya', 'year' => 2023, 'color' => 'Putih', 'odometer' => 21_400],
        'jkt-brio' => ['branch' => 'jakarta', 'model' => 'honda-brio', 'year' => 2023, 'color' => 'Putih', 'odometer' => 18_250],
        'jkt-avanza' => ['branch' => 'jakarta', 'model' => 'toyota-avanza', 'year' => 2022, 'color' => 'Silver', 'odometer' => 34_100],
        'jkt-innova' => ['branch' => 'jakarta', 'model' => 'toyota-innova-zenix', 'year' => 2024, 'color' => 'Putih', 'odometer' => 9_800],
        'jkt-fortuner' => ['branch' => 'jakarta', 'model' => 'toyota-fortuner', 'year' => 2023, 'color' => 'Putih', 'odometer' => 27_600, 'model3d' => true],
        'jkt-alphard' => ['branch' => 'jakarta', 'model' => 'toyota-alphard', 'year' => 2022, 'color' => 'Putih', 'odometer' => 31_900, 'model3d' => true],
        'jkt-bmw' => ['branch' => 'jakarta', 'model' => 'bmw-3-series', 'year' => 2023, 'color' => 'Hitam', 'odometer' => 15_300, 'model3d' => true],
        'bdg-agya' => ['branch' => 'bandung', 'model' => 'toyota-agya', 'year' => 2022, 'color' => 'Merah', 'odometer' => 40_200],
        'bdg-xenia' => ['branch' => 'bandung', 'model' => 'daihatsu-xenia', 'year' => 2022, 'color' => 'Merah', 'odometer' => 38_750],
        'bdg-brio' => ['branch' => 'bandung', 'model' => 'honda-brio', 'year' => 2024, 'color' => 'Putih', 'odometer' => 7_900, 'model3d' => true],
        'bdg-ertiga' => ['branch' => 'bandung', 'model' => 'suzuki-ertiga', 'year' => 2021, 'color' => 'Silver', 'odometer' => 52_300],
        'bdg-xpander' => ['branch' => 'bandung', 'model' => 'mitsubishi-xpander', 'year' => 2023, 'color' => 'Putih', 'odometer' => 23_500],
        'bdg-hrv' => ['branch' => 'bandung', 'model' => 'honda-hr-v', 'year' => 2023, 'color' => 'Abu-abu', 'odometer' => 19_600],
        'bdg-pajero' => ['branch' => 'bandung', 'model' => 'mitsubishi-pajero-sport', 'year' => 2022, 'color' => 'Silver', 'odometer' => 44_800, 'model3d' => true],
        'sby-xenia' => ['branch' => 'surabaya', 'model' => 'daihatsu-xenia', 'year' => 2023, 'color' => 'Putih', 'odometer' => 26_300],
        'sby-brio' => ['branch' => 'surabaya', 'model' => 'honda-brio', 'year' => 2022, 'color' => 'Merah', 'odometer' => 35_400],
        'sby-avanza' => ['branch' => 'surabaya', 'model' => 'toyota-avanza', 'year' => 2023, 'color' => 'Silver', 'odometer' => 22_900],
        'sby-xpander' => ['branch' => 'surabaya', 'model' => 'mitsubishi-xpander', 'year' => 2022, 'color' => 'Hitam', 'odometer' => 41_100],
        'sby-fortuner' => ['branch' => 'surabaya', 'model' => 'toyota-fortuner', 'year' => 2022, 'color' => 'Hitam', 'odometer' => 48_700],
        'sby-hrv' => ['branch' => 'surabaya', 'model' => 'honda-hr-v', 'year' => 2022, 'color' => 'Putih', 'odometer' => 36_500, 'maintenance' => true],
    ];

    /**
     * Condition markers. On a car with a 3D model, `at` names a surface point of that model
     * (see MARKER_POINTS); markers without `at` are placed by area only.
     *
     * @var list<array{car: string, area: ConditionArea, severity: ConditionSeverity, description: string, days_ago: int, at?: string, resolved?: bool, photo?: bool}>
     */
    public const CONDITIONS = [
        ['car' => 'jkt-fortuner', 'at' => 'front', 'area' => ConditionArea::Front, 'severity' => ConditionSeverity::Minor, 'description' => 'Goresan halus ±4 cm di bumper depan.', 'days_ago' => 21, 'photo' => true],
        ['car' => 'jkt-fortuner', 'at' => 'left', 'area' => ConditionArea::Left, 'severity' => ConditionSeverity::Moderate, 'description' => 'Penyok kecil di pintu depan kiri.', 'days_ago' => 21],
        ['car' => 'jkt-alphard', 'at' => 'front', 'area' => ConditionArea::Front, 'severity' => ConditionSeverity::Minor, 'description' => 'Baret halus di sekitar emblem depan.', 'days_ago' => 14],
        ['car' => 'jkt-alphard', 'at' => 'left', 'area' => ConditionArea::Left, 'severity' => ConditionSeverity::Moderate, 'description' => 'Lecet pada pintu geser kiri (sudah dipoles).', 'days_ago' => 45, 'resolved' => true],
        ['car' => 'jkt-bmw', 'at' => 'rear', 'area' => ConditionArea::Rear, 'severity' => ConditionSeverity::Major, 'description' => 'Bumper belakang retak ±10 cm; aman dipakai, menunggu penggantian.', 'days_ago' => 11],
        ['car' => 'bdg-brio', 'at' => 'front', 'area' => ConditionArea::Front, 'severity' => ConditionSeverity::Minor, 'description' => 'Bekas batu kecil di bumper depan.', 'days_ago' => 6],
        ['car' => 'bdg-brio', 'at' => 'rear', 'area' => ConditionArea::Rear, 'severity' => ConditionSeverity::Minor, 'description' => 'Goresan halus di dekat lampu belakang kanan.', 'days_ago' => 6],
        ['car' => 'bdg-pajero', 'at' => 'roof', 'area' => ConditionArea::Roof, 'severity' => ConditionSeverity::Minor, 'description' => 'Baret halus di atap bekas roof rack.', 'days_ago' => 17],
        ['car' => 'bdg-pajero', 'at' => 'rear', 'area' => ConditionArea::Rear, 'severity' => ConditionSeverity::Moderate, 'description' => 'Penyok kecil di pintu bagasi.', 'days_ago' => 17],
        ['car' => 'sby-avanza', 'area' => ConditionArea::Rear, 'severity' => ConditionSeverity::Minor, 'description' => 'Goresan halus di bumper belakang.', 'days_ago' => 34],
        ['car' => 'bdg-xpander', 'area' => ConditionArea::Wheel, 'severity' => ConditionSeverity::Moderate, 'description' => 'Velg depan kiri tergores trotoar.', 'days_ago' => 9],
    ];

    /**
     * Surface points (position and normal, model space) of each Kenney model, taken from its
     * body vertices, so markers sit on the body.
     *
     * @var array<string, array<string, array{0: list<float>, 1: list<float>}>>
     */
    public const MARKER_POINTS = [
        'honda-brio' => [
            'front' => [[0.35, 0.5, 1.3], [0.0, -0.316, 0.949]],
            'rear' => [[-0.125, 0.425, -1.45], [0.0, 0.0, -1.0]],
        ],
        'bmw-3-series' => [
            'front' => [[-0.275, 0.7, 1.15], [0.0, 0.0, 1.0]],
            'left' => [[0.75, 0.7, 0.323], [1.0, 0.0, 0.0]],
            'rear' => [[-0.275, 0.7, -1.25], [0.0, 0.0, -1.0]],
        ],
        'mitsubishi-pajero-sport' => [
            'front' => [[-0.206, 0.5, 1.3], [0.0, 0.316, 0.949]],
            'rear' => [[-0.35, 0.7, -1.4], [0.0, 0.0, -1.0]],
            'roof' => [[-0.25, 1.3, 0.3], [0.0, 1.0, 0.0]],
        ],
        'toyota-fortuner' => [
            'front' => [[0.275, 0.5, 1.25], [0.0, -0.316, 0.949]],
            'left' => [[0.65, 0.576, -0.284], [1.0, 0.0, 0.0]],
            'rear' => [[-0.45, 0.5, -1.15], [0.0, 0.0, -1.0]],
        ],
        'toyota-alphard' => [
            'front' => [[-0.213, 0.5, 1.25], [-0.102, 0.0, 0.995]],
            'left' => [[0.55, 0.8, 0.197], [0.981, 0.196, 0.0]],
            'rear' => [[-0.275, 0.6, -1.35], [0.0, 0.0, -1.0]],
        ],
    ];

    /** @var list<array{name: string, city: string, quote: string, rating: int}> */
    public const TESTIMONIALS = [
        ['name' => 'Rina A.', 'city' => 'Jakarta', 'quote' => 'Proses pesan cepat, mobil bersih dan sesuai foto. Penanda kondisi di model 3D bikin tenang sebelum berangkat.', 'rating' => 5],
        ['name' => 'Dimas P.', 'city' => 'Bandung', 'quote' => 'Harga jelas dari awal, tidak ada biaya tersembunyi. Pengembalian juga gampang.', 'rating' => 5],
        ['name' => 'Sari W.', 'city' => 'Surabaya', 'quote' => 'Staf ramah dan sigap waktu saya butuh ganti jadwal ambil.', 'rating' => 4],
        ['name' => 'Bayu K.', 'city' => 'Jakarta', 'quote' => 'Sewa Innova untuk acara keluarga, kabin lega dan AC dingin.', 'rating' => 5],
        ['name' => 'Maya L.', 'city' => 'Bandung', 'quote' => 'Upload bukti transfer sekali, langsung dikonfirmasi tidak lama kemudian.', 'rating' => 4],
        ['name' => 'Fajar N.', 'city' => 'Surabaya', 'quote' => 'Mobilnya terawat, kilometer dan kondisi dicatat dengan rapi saat serah terima.', 'rating' => 5],
    ];
}
