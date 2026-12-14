const crypto = require('node:crypto');
const express = require('express');
const { z } = require('zod');
const { HttpError } = require('../middleware/errorHandler');
const { parseIsoDateMs } = require('./rooms');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_STAY_NIGHTS = 30;

const createReservationSchema = z.object({
  roomId: z.coerce.number().int().positive(),
  guestName: z
    .string()
    .trim()
    .min(2, 'Nama tamu minimal 2 karakter.')
    .max(100, 'Nama tamu maksimal 100 karakter.')
    .regex(/^[\p{L}\p{N}\s.,'-]+$/u, 'Nama tamu mengandung karakter yang tidak diizinkan.'),
  guestEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email('Format email tidak valid.')
    .max(120, 'Email maksimal 120 karakter.'),
  guestPhone: z
    .string()
    .trim()
    .regex(/^[+0-9\s-]{7,20}$/, 'Nomor telepon harus 7-20 digit atau tanda + / -.'),
  guests: z.coerce.number().int().min(1).max(10),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format check-in harus YYYY-MM-DD.'),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format check-out harus YYYY-MM-DD.'),
  notes: z
    .string()
    .trim()
    .max(300, 'Catatan maksimal 300 karakter.')
    .optional()
    .default('')
});

const listQuerySchema = z.object({
  status: z.enum(['all', 'confirmed', 'cancelled']).optional().default('all'),
  q: z.string().trim().max(60).optional().default('')
});

function maskEmail(email) {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

function maskPhone(phone) {
  const digits = phone.replace(/\s+/g, '');
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

function getTodayJakartaIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function generateBookingCode() {
  return `RSV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function createReservationsRouter(pool, writeLimiter) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      const parsed = listQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new HttpError(400, 'Parameter pencarian tidak valid.');
      }

      const { status, q } = parsed.data;
      const conditions = [];
      const params = [];

      if (status !== 'all') {
        conditions.push('res.status = ?');
        params.push(status);
      }

      if (q) {
        conditions.push('(res.booking_code LIKE ? OR res.guest_name LIKE ?)');
        const pattern = `%${q}%`;
        params.push(pattern, pattern);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const [rows] = await pool.execute(
        `SELECT
          res.id,
          res.booking_code AS bookingCode,
          res.room_id AS roomId,
          r.room_number AS roomNumber,
          r.room_type AS roomType,
          res.guest_name AS guestName,
          res.guest_email AS guestEmail,
          res.guest_phone AS guestPhone,
          res.guests,
          res.check_in AS checkIn,
          res.check_out AS checkOut,
          res.total_price AS totalPrice,
          res.status,
          res.notes,
          res.created_at AS createdAt
        FROM reservations res
        INNER JOIN rooms r ON r.id = res.room_id
        ${whereClause}
        ORDER BY res.created_at DESC, res.id DESC
        LIMIT 100`,
        params
      );

      const reservations = rows.map((row) => ({
        id: row.id,
        bookingCode: row.bookingCode,
        roomId: row.roomId,
        roomNumber: row.roomNumber,
        roomType: row.roomType,
        guestName: row.guestName,
        guestEmailMasked: maskEmail(row.guestEmail),
        guestPhoneMasked: maskPhone(row.guestPhone),
        guests: row.guests,
        checkIn: row.checkIn,
        checkOut: row.checkOut,
        totalPrice: Number(row.totalPrice),
        status: row.status,
        notes: row.notes || '',
        createdAt: row.createdAt
      }));

      return res.json({ reservations });
    } catch (err) {
      return next(err);
    }
  });

  router.post('/', writeLimiter, async (req, res, next) => {
    let conn;
    try {
      if (!req.is('application/json')) {
        throw new HttpError(415, 'Content-Type harus application/json.');
      }

      const parsed = createReservationSchema.safeParse(req.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0];
        throw new HttpError(400, firstIssue ? firstIssue.message : 'Data reservasi tidak valid.');
      }

      const data = parsed.data;
      const inMs = parseIsoDateMs(data.checkIn);
      const outMs = parseIsoDateMs(data.checkOut);
      if (inMs === null || outMs === null) {
        throw new HttpError(400, 'Tanggal kalender tidak valid.');
      }

      const todayMs = parseIsoDateMs(getTodayJakartaIso());
      if (inMs < todayMs) {
        throw new HttpError(400, 'Tanggal check-in tidak boleh sebelum hari ini.');
      }

      const nights = Math.round((outMs - inMs) / MS_PER_DAY);
      if (nights < 1) {
        throw new HttpError(400, 'Tanggal check-out harus setelah tanggal check-in.');
      }
      if (nights > MAX_STAY_NIGHTS) {
        throw new HttpError(400, `Durasi menginap maksimal ${MAX_STAY_NIGHTS} malam.`);
      }

      conn = await pool.getConnection();
      await conn.beginTransaction();

      const [roomRows] = await conn.execute(
        'SELECT id, room_number AS roomNumber, room_type AS roomType, price_per_night AS pricePerNight, max_guests AS maxGuests FROM rooms WHERE id = ? FOR UPDATE',
        [data.roomId]
      );

      if (roomRows.length === 0) {
        throw new HttpError(404, 'Kamar yang dipilih tidak ditemukan.');
      }

      const room = roomRows[0];
      if (data.guests > room.maxGuests) {
        throw new HttpError(
          400,
          `Kamar ${room.roomNumber} (${room.roomType}) maksimal untuk ${room.maxGuests} tamu.`
        );
      }

      const [conflicts] = await conn.execute(
        `SELECT id FROM reservations
         WHERE room_id = ?
           AND status = 'confirmed'
           AND check_in < ?
           AND check_out > ?
         LIMIT 1
         FOR UPDATE`,
        [data.roomId, data.checkOut, data.checkIn]
      );

      if (conflicts.length > 0) {
        throw new HttpError(409, `Kamar ${room.roomNumber} sudah terisi pada rentang tanggal tersebut.`);
      }

      // Always calculate total on the server from authoritative room rates.
      const totalPrice = nights * Number(room.pricePerNight);
      const bookingCode = generateBookingCode();
      const notesValue = data.notes ? data.notes : null;

      const [result] = await conn.execute(
        `INSERT INTO reservations
          (booking_code, room_id, guest_name, guest_email, guest_phone, guests, check_in, check_out, total_price, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?)`,
        [
          bookingCode,
          data.roomId,
          data.guestName,
          data.guestEmail,
          data.guestPhone,
          data.guests,
          data.checkIn,
          data.checkOut,
          totalPrice,
          notesValue
        ]
      );

      await conn.commit();

      return res.status(201).json({
        reservation: {
          id: Number(result.insertId),
          bookingCode,
          roomId: room.id,
          roomNumber: room.roomNumber,
          roomType: room.roomType,
          guestName: data.guestName,
          guestEmailMasked: maskEmail(data.guestEmail),
          guestPhoneMasked: maskPhone(data.guestPhone),
          guests: data.guests,
          checkIn: data.checkIn,
          checkOut: data.checkOut,
          nights,
          totalPrice,
          status: 'confirmed',
          notes: data.notes
        }
      });
    } catch (err) {
      if (conn) {
        await conn.rollback().catch(() => {});
      }
      return next(err);
    } finally {
      if (conn) {
        conn.release();
      }
    }
  });

  router.patch('/:id/cancel', writeLimiter, async (req, res, next) => {
    try {
      const id = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(id) || id < 1 || String(id) !== req.params.id) {
        throw new HttpError(400, 'ID reservasi tidak valid.');
      }

      const [existing] = await pool.execute(
        'SELECT id, booking_code AS bookingCode, status FROM reservations WHERE id = ?',
        [id]
      );

      if (existing.length === 0) {
        throw new HttpError(404, 'Reservasi tidak ditemukan.');
      }

      if (existing[0].status === 'cancelled') {
        throw new HttpError(409, 'Reservasi sudah berstatus dibatalkan.');
      }

      await pool.execute(
        "UPDATE reservations SET status = 'cancelled' WHERE id = ? AND status = 'confirmed'",
        [id]
      );

      return res.json({
        reservation: {
          id,
          bookingCode: existing[0].bookingCode,
          status: 'cancelled'
        }
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = { createReservationsRouter };
