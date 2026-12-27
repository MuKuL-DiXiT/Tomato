# Tomato Frontend API Gaps

Features described in `docs/design/LOOP.md` that the current backend does not support yet (per rules, these are omitted rather than fabricated):

1. **Ratings, Review Counts, Delivery Fees & Promo Offers (Customer `/` & `/restaurants/:id`)**
   - `GET /api/restaurants` returns `id`, `name`, `location`, `prep_minutes`, `verification_status`, `cuisine`, `address`, `fssai_license`, `verified_at`, `rejection_reason`, `menu`. It has no rating, review count, delivery fee, minimum order, or offer/discount fields.
2. **Menu Categories, Dish Descriptions, Dish Images & Availability/Prep-Time Editing (`/restaurants/:id` & `/restaurant`)**
   - `menu_items` only stores `id`, `restaurant_id`, `name`, `price`. There are no category, description, image URL, availability toggle, or edit/delete menu item endpoints (`POST /api/restaurant/menu` only adds `{ name, price }`), nor an endpoint to update `prep_minutes`.
3. **Rider Pay / Estimated Earnings (`/rider`)**
   - `GET /api/riders/:id/board` offers only include `offer_id`, `order_id`, `restaurant_name`, `pickup`, `drop`, `distance_m`, `seconds_left`. No payout or earnings fields exist.
4. **Rider Details on Order Tracking (`/orders/:id`)**
   - `GET /api/orders/:id/track` `snapshot` includes `rider_id` and `rider_location` (`lat`, `lng`, `recorded_at`, `online`), but not rider name, phone, or vehicle details.
5. **Email Delivery for Verification & Password Reset (`/forgot-password`, `/verify-email`)**
   - `POST /api/auth/verify-email/request` and `POST /api/auth/password-reset/request` persist hashed tokens and return the raw token in non-production, but no SMTP/email provider is wired in production yet.
