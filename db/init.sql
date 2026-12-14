CREATE TABLE IF NOT EXISTS rooms (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  room_number VARCHAR(16) NOT NULL,
  room_type VARCHAR(64) NOT NULL,
  price_per_night INT UNSIGNED NOT NULL,
  max_guests TINYINT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_rooms_number (room_number),
  CONSTRAINT chk_rooms_price CHECK (price_per_night > 0),
  CONSTRAINT chk_rooms_guests CHECK (max_guests >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reservations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  booking_code VARCHAR(24) NOT NULL,
  room_id INT UNSIGNED NOT NULL,
  guest_name VARCHAR(100) NOT NULL,
  guest_email VARCHAR(120) NOT NULL,
  guest_phone VARCHAR(24) NOT NULL,
  guests TINYINT UNSIGNED NOT NULL,
  check_in DATE NOT NULL,
  check_out DATE NOT NULL,
  total_price BIGINT UNSIGNED NOT NULL,
  status ENUM('confirmed', 'cancelled') NOT NULL DEFAULT 'confirmed',
  notes VARCHAR(300) NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reservations_code (booking_code),
  KEY idx_reservations_room_dates (room_id, status, check_in, check_out),
  KEY idx_reservations_created (created_at),
  CONSTRAINT fk_reservations_room FOREIGN KEY (room_id) REFERENCES rooms (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_reservations_dates CHECK (check_out > check_in),
  CONSTRAINT chk_reservations_guests CHECK (guests >= 1),
  CONSTRAINT chk_reservations_total CHECK (total_price > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO rooms (room_number, room_type, price_per_night, max_guests, description) VALUES
  ('101', 'Standard Single', 450000, 1, 'Kamar ringkas dengan satu tempat tidur single dan meja kerja.'),
  ('102', 'Standard Twin', 550000, 2, 'Dua tempat tidur single, cocok untuk perjalanan bisnis atau rekan kerja.'),
  ('201', 'Deluxe Queen', 750000, 2, 'Tempat tidur queen, pencahayaan alami, dan area duduk terpisah.'),
  ('202', 'Family Suite', 1150000, 4, 'Dua kamar terhubung dengan kapasitas hingga empat tamu.');
