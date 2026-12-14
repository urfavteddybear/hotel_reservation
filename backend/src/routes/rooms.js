const express = require('express');
const { z } = require('zod');
const { HttpError } = require('../middleware/errorHandler');

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function parseIsoDateMs(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function createRoomsRouter(pool) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      const { checkIn, checkOut } = req.query;

      if ((checkIn && !checkOut) || (!checkIn && checkOut)) {
        throw new HttpError(400, 'Parameter checkIn dan checkOut harus diisi bersamaan.');
      }

      if (checkIn && checkOut) {
        const parsedIn = dateSchema.safeParse(checkIn);
        const parsedOut = dateSchema.safeParse(checkOut);
        if (!parsedIn.success || !parsedOut.success) {
          throw new HttpError(400, 'Format tanggal harus YYYY-MM-DD.');
        }

        const inMs = parseIsoDateMs(parsedIn.data);
        const outMs = parseIsoDateMs(parsedOut.data);
        if (inMs === null || outMs === null || outMs <= inMs) {
          throw new HttpError(400, 'Tanggal check-out harus setelah check-in.');
        }

        const [rows] = await pool.execute(
          `SELECT
            r.id,
            r.room_number AS roomNumber,
            r.room_type AS roomType,
            r.price_per_night AS pricePerNight,
            r.max_guests AS maxGuests,
            r.description,
            NOT EXISTS (
              SELECT 1 FROM reservations res
              WHERE res.room_id = r.id
                AND res.status = 'confirmed'
                AND res.check_in < ?
                AND res.check_out > ?
            ) AS available
          FROM rooms r
          ORDER BY r.room_number ASC`,
          [parsedOut.data, parsedIn.data]
        );

        return res.json({
          rooms: rows.map((row) => ({ ...row, available: Boolean(row.available) }))
        });
      }

      const [rows] = await pool.execute(
        `SELECT
          id,
          room_number AS roomNumber,
          room_type AS roomType,
          price_per_night AS pricePerNight,
          max_guests AS maxGuests,
          description
        FROM rooms
        ORDER BY room_number ASC`
      );

      return res.json({ rooms: rows });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = { createRoomsRouter, parseIsoDateMs };
