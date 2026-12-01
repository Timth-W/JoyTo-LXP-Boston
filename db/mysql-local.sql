CREATE DATABASE IF NOT EXISTS joyto CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE joyto;

CREATE TABLE app_state (
  id VARCHAR(64) PRIMARY KEY,
  payload JSON NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE users (
  id VARCHAR(64) PRIMARY KEY,
  role ENUM('senior', 'companion', 'family') NOT NULL,
  email VARCHAR(255) UNIQUE,
  password_hash CHAR(64),
  managed BOOLEAN NOT NULL DEFAULT FALSE,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  bio_en TEXT NOT NULL,
  bio_fr TEXT NOT NULL,
  health_restrictions VARCHAR(500),
  share_health_with_companion BOOLEAN NOT NULL DEFAULT FALSE,
  sector ENUM('gardens', 'centre', 'station', 'university') NOT NULL,
  interests JSON NOT NULL DEFAULT ('[]'),
  availability JSON NOT NULL DEFAULT ('[]'),
  invite_code VARCHAR(32) DEFAULT NULL UNIQUE,
  senior_access_invite_hash CHAR(64) DEFAULT NULL UNIQUE,
  senior_access_invite_expires_at DATETIME DEFAULT NULL,
  locale ENUM('en', 'fr') NOT NULL DEFAULT 'en',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  demo TINYINT(1) NOT NULL DEFAULT 0,
  CHECK (invite_code IS NULL OR role = 'senior'),
  CHECK (health_restrictions IS NULL OR role = 'senior'),
  CHECK (NOT share_health_with_companion OR role = 'senior'),
  CHECK ((managed AND role = 'senior' AND email IS NULL AND password_hash IS NULL AND invite_code IS NULL)
      OR (NOT managed AND email IS NOT NULL AND password_hash IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE companion_profiles (
  user_id VARCHAR(64) PRIMARY KEY,
  sectors JSON NOT NULL DEFAULT ('[]'),
  verified TINYINT(1) NOT NULL DEFAULT 0,
  verified_at DATETIME NULL,
  CONSTRAINT fk_companion_profiles_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE family_links (
  id VARCHAR(64) PRIMARY KEY,
  senior_id VARCHAR(64) NOT NULL,
  family_id VARCHAR(64) NOT NULL,
  relation ENUM('son', 'daughter', 'grandchild', 'partner', 'friend', 'neighbour', 'other') NOT NULL,
  senior_access_granted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_family_link (senior_id, family_id),
  CONSTRAINT fk_family_links_senior FOREIGN KEY (senior_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_family_links_family FOREIGN KEY (family_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE mood_check_ins (
  senior_id VARCHAR(64) NOT NULL,
  id CHAR(32) NOT NULL,
  mood ENUM('good', 'okay', 'low') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (senior_id, id),
  KEY idx_mood_check_ins_senior_created (senior_id, created_at DESC),
  CONSTRAINT fk_mood_check_ins_senior FOREIGN KEY (senior_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE activities (
  id VARCHAR(64) PRIMARY KEY,
  title_en VARCHAR(255) NOT NULL,
  title_fr VARCHAR(255) NOT NULL,
  description_en TEXT NOT NULL,
  description_fr TEXT NOT NULL,
  category ENUM('gardening', 'cooking', 'games', 'culture', 'walk', 'music', 'coffee') NOT NULL,
  starts_at DATETIME NOT NULL,
  place_en VARCHAR(255) NOT NULL,
  place_fr VARCHAR(255) NOT NULL,
  sector ENUM('gardens', 'centre', 'station', 'university') NOT NULL,
  capacity INT NOT NULL CHECK (capacity > 0),
  accompanied_group BOOLEAN NOT NULL DEFAULT FALSE,
  price_cents INT NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  organizer_en VARCHAR(255) NOT NULL,
  organizer_fr VARCHAR(255) NOT NULL,
  latitude DECIMAL(9,6) NULL,
  longitude DECIMAL(9,6) NULL,
  map_x DECIMAL(5,2) NULL,
  map_y DECIMAL(5,2) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE registrations (
  id VARCHAR(64) PRIMARY KEY,
  activity_id VARCHAR(64) NOT NULL,
  senior_id VARCHAR(64) NOT NULL,
  via ENUM('assistant', 'manual', 'catalogue') NOT NULL DEFAULT 'catalogue',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_registration (activity_id, senior_id),
  CONSTRAINT fk_registrations_activity FOREIGN KEY (activity_id) REFERENCES activities(id) ON DELETE CASCADE,
  CONSTRAINT fk_registrations_senior FOREIGN KEY (senior_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE missions (
  id VARCHAR(64) PRIMARY KEY,
  senior_id VARCHAR(64) NOT NULL,
  booked_by_id VARCHAR(64) NOT NULL,
  payer_id VARCHAR(64) NOT NULL,
  activity_id VARCHAR(64) NULL,
  type ENUM('activity', 'walk', 'errands', 'company') NOT NULL,
  note TEXT NOT NULL,
  starts_at DATETIME NOT NULL,
  duration_min INT NOT NULL CHECK (duration_min BETWEEN 60 AND 240),
  sector ENUM('gardens', 'centre', 'station', 'university') NOT NULL,
  meeting_point VARCHAR(255) NOT NULL,
  accommodation_notes VARCHAR(300),
  share_accommodations_with_companion BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('open', 'confirmed', 'done', 'cancelled') NOT NULL DEFAULT 'open',
  via ENUM('assistant', 'manual', 'catalogue') NOT NULL DEFAULT 'manual',
  cancel_reason TEXT NULL,
  late_cancel BOOLEAN NOT NULL DEFAULT FALSE,
  auto_accept_verified_companion BOOLEAN NOT NULL DEFAULT FALSE,
  rating INT NULL CHECK (rating BETWEEN 1 AND 5),
  review TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_missions_senior FOREIGN KEY (senior_id) REFERENCES users(id),
  CONSTRAINT fk_missions_booked_by FOREIGN KEY (booked_by_id) REFERENCES users(id),
  CONSTRAINT fk_missions_payer FOREIGN KEY (payer_id) REFERENCES users(id),
  CONSTRAINT fk_missions_activity FOREIGN KEY (activity_id) REFERENCES activities(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE visit_reports (
  mission_id VARCHAR(64) PRIMARY KEY,
  summary VARCHAR(300) NOT NULL,
  share_report_with_senior BOOLEAN NOT NULL DEFAULT FALSE,
  shared_at DATETIME NOT NULL,
  CONSTRAINT fk_visit_reports_mission FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE app_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  acting_senior_id VARCHAR(64) NULL,
  expires_at DATETIME NOT NULL,
  CONSTRAINT fk_app_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_app_sessions_senior FOREIGN KEY (acting_senior_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE offers (
  id VARCHAR(64) PRIMARY KEY,
  mission_id VARCHAR(64) NOT NULL,
  companion_id VARCHAR(64) NOT NULL,
  status ENUM('pending', 'accepted', 'declined', 'withdrawn') NOT NULL DEFAULT 'pending',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  accepted_flag TINYINT GENERATED ALWAYS AS (CASE WHEN status = 'accepted' THEN 1 ELSE NULL END) STORED,
  UNIQUE KEY uq_offer_per_companion (mission_id, companion_id),
  UNIQUE KEY uq_one_accepted_offer (mission_id, accepted_flag),
  CONSTRAINT fk_offers_mission FOREIGN KEY (mission_id) REFERENCES missions(id) ON DELETE CASCADE,
  CONSTRAINT fk_offers_companion FOREIGN KEY (companion_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE payments (
  id VARCHAR(64) PRIMARY KEY,
  mission_id VARCHAR(64) NOT NULL UNIQUE,
  payer_id VARCHAR(64) NOT NULL,
  amount_cents INT NOT NULL,
  gift_minutes INT NOT NULL DEFAULT 0,
  card_cents INT NOT NULL,
  status ENUM('authorized', 'captured', 'refunded') NOT NULL DEFAULT 'authorized',
  provider_reference VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_payments_mission FOREIGN KEY (mission_id) REFERENCES missions(id),
  CONSTRAINT fk_payments_payer FOREIGN KEY (payer_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE gift_cards (
  id VARCHAR(64) PRIMARY KEY,
  buyer_id VARCHAR(64) NOT NULL,
  senior_id VARCHAR(64) NOT NULL,
  minutes_total INT NOT NULL,
  minutes_left INT NOT NULL CHECK (minutes_left >= 0),
  price_cents INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_gift_cards_buyer FOREIGN KEY (buyer_id) REFERENCES users(id),
  CONSTRAINT fk_gift_cards_senior FOREIGN KEY (senior_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE notifications (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  type VARCHAR(64) NOT NULL,
  params JSON NOT NULL,
  href VARCHAR(255) NOT NULL,
  read_flag TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notifications_user_created (user_id, created_at DESC),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE chat_messages (
  id VARCHAR(64) PRIMARY KEY,
  senior_id VARCHAR(64) NOT NULL,
  sender ENUM('user', 'ai') NOT NULL,
  text TEXT NOT NULL,
  payload JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_chat_messages_senior FOREIGN KEY (senior_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Demo seed data mirroring createSeed() in src/lib/seed.ts
INSERT INTO users (
  id, role, email, password_hash, first_name, last_name, bio_en, bio_fr,
  sector, interests, availability, invite_code, locale, created_at, demo
) VALUES
  ('u-marie', 'senior', 'marie@demo.joyto.app', '77f36ab7c4ac17f440b87897086522e66863b5ca0546c3f68df4eb6085677f7d', 'Marie', 'Lefèvre',
   'Retired primary school teacher. I love my little flowery balcony.',
   'Ancienne institutrice, j\'adore mon petit balcon fleuri.',
   'gardens', JSON_ARRAY('gardening', 'cooking', 'walk'), JSON_ARRAY('wed-pm', 'sat-am', 'sat-pm', 'sun-am'), 'JOY-4821', 'en', '2026-10-01 09:00:00', 1),
  ('u-jeanne', 'senior', 'jeanne@demo.joyto.app', '23b99ce04ee9bf28b9ed8335341c884211148a50de7f74fd12fd91f6fb9cfc20', 'Jeanne', 'Morel',
   'Avid reader, always up for a coffee.',
   'Lectrice assidue, toujours partante pour un café.',
   'gardens', JSON_ARRAY('gardening', 'cooking', 'coffee'), JSON_ARRAY('tue-am', 'sat-pm'), 'JOY-3307', 'en', '2026-10-01 09:00:00', 1),
  ('u-andre', 'senior', 'andre@demo.joyto.app', '7e0ebff6f514d1a1ed0249b7e853baec28af65d12e71ff28ed741242082eecd9', 'André', 'Duval',
   'Former dock worker, I sing in the choir.',
   'Ancien docker, je chante dans la chorale.',
   'gardens', JSON_ARRAY('gardening', 'music', 'walk'), JSON_ARRAY('sat-pm', 'sun-am', 'mon-pm'), 'JOY-5512', 'en', '2026-10-01 09:00:00', 1),
  ('u-paul', 'senior', 'paul@demo.joyto.app', '27d9e35936c3244b6572a3113f16f5ba31160b040e4cb7b18ead14d930ad35d6', 'Paul', 'Benoît',
   'A formidable card player.',
   'Joueur de belote redoutable.',
   'centre', JSON_ARRAY('games', 'culture', 'walk'), JSON_ARRAY('fri-pm', 'sun-am'), 'JOY-6190', 'en', '2026-10-01 09:00:00', 1),
  ('u-karim', 'companion', 'karim@demo.joyto.app', '39fc91ce826e6deb353da05a9169a1b50a5cad00075d92c04f2da36b4a065ec3', 'Karim', 'Haddad',
   '22, sports science student. I grow tomatoes on my balcony.',
   '22 ans, étudiant en STAPS. Je cultive des tomates sur mon balcon.',
   'university', JSON_ARRAY('gardening', 'culture', 'games'), JSON_ARRAY('fri-pm', 'sat-am', 'sat-pm', 'sun-am'), NULL, 'en', '2026-10-01 09:00:00', 1),
  ('u-lea', 'companion', 'lea@demo.joyto.app', 'fbf66703ad79bb02f2fc8f3f32e3528c9b742911cb997587325d5ebcdcf9c19a', 'Léa', 'Martin',
   '24, nursing student. I cook for my whole flatshare.',
   '24 ans, étudiante infirmière. Je cuisine pour toute ma colocation.',
   'centre', JSON_ARRAY('cooking', 'music', 'coffee'), JSON_ARRAY('tue-am', 'wed-pm', 'thu-am', 'sun-am'), NULL, 'en', '2026-10-01 09:00:00', 1),
  ('u-tom', 'companion', 'tom@demo.joyto.app', '77192df82bf3ba27672ede06c14f7e41a8612ee6908726e37c410c0e471570f9', 'Tom', 'Girard',
   'History student and board game fan.',
   'Étudiant en histoire, fan de jeux de plateau.',
   'station', JSON_ARRAY('games', 'culture'), JSON_ARRAY('fri-pm', 'sat-pm'), NULL, 'en', '2026-10-01 09:00:00', 1),
  ('u-sophie', 'family', 'sophie@demo.joyto.app', 'fdc4a41311350b53bc838cd03262f5b1f2c6ffd6b42abaf58bd6d189408b4907', 'Sophie', 'Lefèvre',
   'Marie\'s daughter. I live 500 km away.',
   'Fille de Marie, j\'habite à 500 km.',
   'centre', JSON_ARRAY(), JSON_ARRAY(), NULL, 'en', '2026-10-01 09:00:00', 1);

INSERT INTO companion_profiles (user_id, sectors, verified, verified_at) VALUES
  ('u-karim', JSON_ARRAY('gardens', 'centre', 'university'), 1, '2026-10-01 09:00:00'),
  ('u-lea', JSON_ARRAY('centre', 'gardens', 'station'), 1, '2026-10-01 09:00:00'),
  ('u-tom', JSON_ARRAY('station', 'centre'), 0, NULL);

INSERT INTO family_links (id, senior_id, family_id, relation, created_at) VALUES
  ('l1', 'u-marie', 'u-sophie', 'daughter', '2026-10-01 09:00:00');

INSERT INTO activities (
  id, title_en, title_fr, description_en, description_fr, category, starts_at,
  place_en, place_fr, sector, capacity, price_cents, organizer_en, organizer_fr,
  latitude, longitude, map_x, map_y
) VALUES
  ('a0', 'Monthly coffee morning', 'Café-rencontre du mois', 'Coffee, biscuits and neighbourhood news.', 'Un café, des biscuits et les nouvelles du quartier.', 'coffee', '2026-10-29 10:00:00', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'gardens', 14, 0, 'Gardens community centre', 'Maison de quartier des Jardins', NULL, NULL, 18.00, 83.00),
  ('a2', 'Board games afternoon', 'Après-midi jeux de société', 'Cards, Scrabble and ludo in a quiet room.', 'Belote, Scrabble et petits chevaux, dans une salle calme.', 'games', '2026-11-13 14:00:00', 'Café near Place des Vosges, Paris 4e', 'Café près de la place des Vosges, Paris 4e', 'centre', 12, 0, 'Players\' club', 'Club des Joueurs', NULL, NULL, 81.00, 37.00),
  ('a1', 'Community garden workshop', 'Atelier au jardin partagé', 'Planting spring bulbs. Tools provided, benches on site.', 'Plantation des bulbes de printemps. Outils fournis, bancs sur place.', 'gardening', '2026-11-14 14:30:00', 'Jardin des Thermopyles, rue des Thermopyles, Paris 14e', 'Jardin des Thermopyles, rue des Thermopyles, Paris 14e', 'gardens', 8, 0, 'Lime Tree association', 'Association Les Tilleuls', NULL, NULL, 22.00, 75.00),
  ('a3', 'Walk in Square du Temple', 'Balade au square du Temple', 'One hour at a gentle pace, with breaks on the benches.', 'Une heure de marche à petit rythme, avec des pauses sur les bancs.', 'walk', '2026-11-15 10:00:00', 'Square du Temple – Elie Wiesel, 64 rue de Bretagne, Paris 3e', 'Square du Temple – Elie Wiesel, 64 rue de Bretagne, Paris 3e', 'centre', 15, 0, 'Sunday walkers', 'Marcheurs du dimanche', NULL, NULL, 59.00, 23.00),
  ('a4', 'Autumn soup to share', 'Soupe d''automne à partager', 'We peel, we cook, then we have lunch together.', 'On épluche, on cuisine, puis on déjeune ensemble.', 'cooking', '2026-11-17 10:00:00', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'gardens', 10, 0, 'Gardens community centre', 'Maison de quartier des Jardins', NULL, NULL, 18.00, 83.00),
  ('a5', 'Guided tour of the Fine Arts Museum', 'Visite guidée du musée des Beaux-Arts', 'Seaside landscapes, seated tour available.', 'Les paysages de bord de mer, visite assise possible.', 'culture', '2026-11-20 15:00:00', 'Petit Palais, avenue Winston-Churchill, Paris 8e', 'Petit Palais, avenue Winston-Churchill, Paris 8e', 'gardens', 12, 0, 'Fine Arts Museum', 'Musée des Beaux-Arts', NULL, NULL, 33.00, 35.00),
  ('a6', 'Neighbours'' choir', 'Chorale des voisins', 'Popular French songs, no experience needed.', 'Chansons françaises, aucune expérience nécessaire.', 'music', '2026-11-23 17:00:00', 'Conservatoire Darius Milhaud, 2 impasse Vandal, Paris 14e', 'Conservatoire Darius Milhaud, 2 impasse Vandal, Paris 14e', 'gardens', 20, 0, 'Gardens choir', 'Chorale des Jardins', NULL, NULL, 10.00, 72.00),
  ('a7', 'Neighbourhood coffee morning', 'Café-rencontre du quartier', 'The monthly get-together for local residents.', 'Le rendez-vous mensuel des habitants.', 'coffee', '2026-11-26 10:00:00', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'gardens', 14, 0, 'Gardens community centre', 'Maison de quartier des Jardins', NULL, NULL, 18.00, 83.00),
  ('a8', 'Rose pruning', 'Taille des rosiers', 'Learn to prune before winter, with the town gardener.', 'Apprendre à tailler avant l\'hiver, avec le jardinier de la ville.', 'gardening', '2026-11-28 14:00:00', 'Jardin Alice Millat, 11 ter rue d’Alésia, Paris 14e', 'Jardin Alice Millat, 11 ter rue d’Alésia, Paris 14e', 'gardens', 8, 0, 'Lime Tree association', 'Association Les Tilleuls', NULL, NULL, 38.00, 83.00),
  ('a10', 'Tea and crosswords', 'Thé et mots croisés', 'A pot of tea, the weekly crossword and a good chat.', 'Une théière, la grille de la semaine et une bonne discussion.', 'coffee', '2026-11-13 17:00:00', 'Bibliothèque Georges Brassens, 38 rue Gassendi, Paris 14e', 'Bibliothèque Georges Brassens, 38 rue Gassendi, Paris 14e', 'gardens', 10, 0, 'Gardens library', 'Bibliothèque des Jardins', NULL, NULL, 29.00, 68.00),
  ('a9', 'Apple tart workshop', 'Atelier tarte aux pommes', 'Grandma\'s recipe, tasting on site.', 'Recette de grand-mère, dégustation sur place.', 'cooking', '2026-12-02 14:00:00', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'gardens', 10, 1200, 'Gardens community centre', 'Maison de quartier des Jardins', NULL, NULL, 18.00, 83.00),
  ('a11', 'Holiday card workshop', 'Atelier cartes de vœux', 'Make a card for someone you care about. Materials and examples are provided.', 'Créez une carte pour un proche. Le matériel et des modèles sont fournis.', 'culture', '2026-12-03 14:30:00', 'Maison du jardinage et du compostage, 41 rue Paul-Belmondo, Paris 12e', 'Maison du jardinage et du compostage, 41 rue Paul-Belmondo, Paris 12e', 'station', 12, 800, 'Paper and Colours club', 'Club Papier et Couleurs', NULL, NULL, 81.00, 69.00),
  ('a12', 'Music quiz at the café', 'Quiz musical au café', 'Guess familiar songs in small teams. Come on your own or with a friend.', 'Devinez des chansons connues en petites équipes. Venez seul ou avec un ami.', 'games', '2026-12-05 15:00:00', 'Café near Place des Vosges, Paris 4e', 'Café près de la place des Vosges, Paris 4e', 'centre', 16, 0, 'Players\' club', 'Club des Joueurs', NULL, NULL, 81.00, 37.00),
  ('a13', 'Acoustic concert at the library', 'Concert acoustique à la médiathèque', 'Local musicians play a short guitar and violin concert. Seating is available throughout.', 'Des musiciens du quartier jouent de la guitare et du violon. Des places assises sont prévues pour tout le concert.', 'music', '2026-12-09 16:00:00', 'Bibliothèque Rainer Maria Rilke, 88 ter boulevard de Port-Royal, Paris 5e', 'Bibliothèque Rainer Maria Rilke, 88 ter boulevard de Port-Royal, Paris 5e', 'university', 24, 0, 'University music club', 'Club de musique universitaire', NULL, NULL, 51.00, 74.00),
  ('a14', 'A gentle riverside walk', 'Balade au bord de la rivière', 'A 45-minute walk on a flat path, with a break on the benches by the river.', 'Une promenade de 45 minutes sur un chemin plat, avec une pause sur les bancs au bord de l’eau.', 'walk', '2026-12-12 10:30:00', 'Parc de Bercy, côté rue Joseph-Kessel, Paris 12e', 'Parc de Bercy, côté rue Joseph-Kessel, Paris 12e', 'station', 14, 0, 'Riverside walking group', 'Groupe de marche des Berges', NULL, NULL, 76.00, 80.00),
  ('a15', 'Houseplant cuttings workshop', 'Atelier boutures et plantes d’intérieur', 'Learn to take a cutting and bring a plant home. Pots and tools are provided.', 'Apprenez à faire une bouture et repartez avec une plante. Les pots et les outils sont fournis.', 'gardening', '2026-12-13 10:00:00', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'gardens', 10, 1000, 'Lime Tree association', 'Association Les Tilleuls', NULL, NULL, 18.00, 83.00),
  ('a16', 'Winter soup recipe swap', 'Échange de recettes de soupes d’hiver', 'Bring a favourite recipe or come to gather ideas. Share tips for easy winter soups.', 'Apportez une recette ou venez chercher des idées. Échangez vos astuces pour préparer des soupes d’hiver.', 'cooking', '2026-12-04 10:30:00', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'Centre Paris Anim’ Marc Sangnier, 20–24 avenue Marc-Sangnier, Paris 14e', 'gardens', 14, 0, 'Gardens community centre', 'Maison de quartier des Jardins', NULL, NULL, 18.00, 83.00),
  ('a17', 'Neighbourhood photo exhibition', 'Exposition photo du quartier', 'Discover photos of the neighbourhood past and present. Seats are available throughout the exhibition.', 'Découvrez des photos du quartier d’hier et d’aujourd’hui. Des sièges sont disponibles dans les salles.', 'culture', '2026-12-06 15:00:00', 'Bercy Village, cour Saint-Émilion, Paris 12e', 'Bercy Village, cour Saint-Émilion, Paris 12e', 'station', 20, 0, 'Neighbourhood photography club', 'Club photo du quartier', NULL, NULL, 90.00, 78.00),
  ('a18', 'Neighbourhood coffee and chat', 'Café et papotage entre voisins', 'Meet your neighbours over a coffee or tea provided by the library.', 'Rencontrez vos voisins autour d’un café ou d’un thé offert par la bibliothèque.', 'coffee', '2026-12-07 10:00:00', 'Bibliothèque Georges Brassens, 38 rue Gassendi, Paris 14e', 'Bibliothèque Georges Brassens, 38 rue Gassendi, Paris 14e', 'gardens', 14, 0, 'Gardens library', 'Bibliothèque des Jardins', NULL, NULL, 29.00, 68.00),
  ('a19', 'Seed swap', 'Troc de graines', 'Trade seeds and planting tips. You can also come without seeds and take home a few to try.', 'Échangez des graines et des conseils. Vous pouvez venir les mains vides et repartir avec quelques graines à semer.', 'gardening', '2026-12-08 14:00:00', 'Jardin Alice Millat, 11 ter rue d’Alésia, Paris 14e', 'Jardin Alice Millat, 11 ter rue d’Alésia, Paris 14e', 'gardens', 14, 0, 'Lime Tree association', 'Association Les Tilleuls', NULL, NULL, 38.00, 83.00),
  ('a20', 'Board games and snacks', 'Jeux de société et goûter', 'Try a board game with someone to explain the rules. A drink and a slice of cake are included.', 'Essayez un jeu de société avec quelqu’un pour vous expliquer les règles. Une boisson et une part de gâteau sont comprises.', 'games', '2026-12-10 14:30:00', 'Café near Place des Vosges, Paris 4e', 'Café près de la place des Vosges, Paris 4e', 'centre', 12, 600, 'Players’ club', 'Club des Joueurs', NULL, NULL, 81.00, 37.00),
  ('a21', 'Piano and cello recital', 'Récital de piano et violoncelle', 'Listen to a 45-minute recital of piano and cello duets. Seating is provided.', 'Écoutez 45 minutes de duos de piano et de violoncelle. Des places assises sont prévues.', 'music', '2026-12-11 16:00:00', 'Conservatoire Darius Milhaud, 2 impasse Vandal, Paris 14e', 'Conservatoire Darius Milhaud, 2 impasse Vandal, Paris 14e', 'gardens', 24, 1200, 'Gardens music society', 'Société musicale des Jardins', NULL, NULL, 10.00, 72.00),
  ('a22', 'Guided heritage walk', 'Balade guidée du patrimoine', 'Discover local landmarks on a flat route with frequent stops. The price includes the guided tour.', 'Découvrez les lieux historiques du quartier sur un parcours plat, avec des pauses régulières. Le tarif comprend la visite guidée.', 'walk', '2026-12-14 10:30:00', 'Place des Vosges, Paris 4e', 'Place des Vosges, Paris 4e', 'centre', 12, 900, 'Local heritage association', 'Association du patrimoine local', NULL, NULL, 74.00, 29.00),
  ('a23', 'Coffee and pastry tasting', 'Dégustation de cafés et de pâtisseries', 'Try two coffees and a selection of small pastries. Decaffeinated coffee is available.', 'Goûtez deux cafés et un assortiment de petites pâtisseries. Du café décaféiné est disponible.', 'coffee', '2026-12-15 15:00:00', 'Café near Place des Vosges, Paris 4e', 'Café près de la place des Vosges, Paris 4e', 'centre', 10, 850, 'Market Café', 'Café du Marché', NULL, NULL, 81.00, 37.00);

UPDATE activities SET accompanied_group = TRUE WHERE id IN ('a22', 'a24');

INSERT INTO registrations (id, activity_id, senior_id, via, created_at) VALUES
  ('r1', 'a0', 'u-marie', 'catalogue', '2026-10-02 09:00:00'),
  ('r2', 'a0', 'u-jeanne', 'catalogue', '2026-10-02 09:00:00'),
  ('r3', 'a1', 'u-jeanne', 'assistant', '2026-10-10 11:00:00'),
  ('r4', 'a1', 'u-andre', 'catalogue', '2026-10-10 11:00:00'),
  ('r5', 'a2', 'u-paul', 'catalogue', '2026-10-12 18:00:00'),
  ('r6', 'a3', 'u-andre', 'assistant', '2026-10-12 18:00:00'),
  ('r7', 'a3', 'u-paul', 'catalogue', '2026-10-12 18:00:00'),
  ('r8', 'a4', 'u-jeanne', 'catalogue', '2026-10-12 18:00:00'),
  ('r9', 'a6', 'u-andre', 'catalogue', '2026-10-14 13:00:00'),
  ('r10', 'a8', 'u-jeanne', 'assistant', '2026-10-14 13:00:00'),
  ('r11', 'a10', 'u-marie', 'catalogue', '2026-10-14 13:00:00'),
  ('r12', 'a10', 'u-jeanne', 'catalogue', '2026-10-14 13:00:00');

INSERT INTO missions (
  id, senior_id, booked_by_id, payer_id, activity_id, type, note, starts_at, duration_min,
  sector, meeting_point, status, via, created_at
) VALUES
  ('m1', 'u-paul', 'u-paul', 'u-paul', 'a3', 'walk', 'I walk slowly, I would like someone patient.', '2026-11-15 09:45:00', 90, 'centre', 'Entrée du square du Temple, 64 rue de Bretagne, Paris 3e', 'open', 'assistant', '2026-11-10 09:00:00'),
  ('m2', 'u-jeanne', 'u-jeanne', 'u-jeanne', 'a4', 'activity', 'Stairs are difficult for me.', '2026-11-17 09:45:00', 150, 'gardens', 'Accueil du centre Paris Anim’ Marc Sangnier, Paris 14e', 'confirmed', 'manual', '2026-11-08 11:00:00'),
  ('m3', 'u-marie', 'u-sophie', 'u-sophie', NULL, 'company', 'A coffee and a chat.', '2026-10-29 09:30:00', 120, 'gardens', 'Parvis de la mairie du 14e, place Ferdinand-Brunot, Paris 14e', 'done', 'manual', '2026-10-25 18:00:00');

INSERT INTO offers (id, mission_id, companion_id, status, created_at) VALUES
  ('o1', 'm2', 'u-lea', 'accepted', '2026-11-08 15:00:00'),
  ('o2', 'm3', 'u-lea', 'accepted', '2026-10-26 10:00:00');

INSERT INTO payments (id, mission_id, payer_id, amount_cents, gift_minutes, card_cents, status, created_at) VALUES
  ('p2', 'm2', 'u-jeanne', 6250, 0, 6250, 'authorized', '2026-11-08 11:00:00'),
  ('p3', 'm3', 'u-sophie', 5000, 0, 5000, 'captured', '2026-10-25 18:00:00');

INSERT INTO gift_cards (id, buyer_id, senior_id, minutes_total, minutes_left, price_cents, created_at) VALUES
  ('g1', 'u-sophie', 'u-marie', 300, 300, 11500, '2026-11-01 20:00:00');

INSERT INTO notifications (id, user_id, type, params, href, read_flag, created_at) VALUES
  ('n1', 'u-marie', 'giftReceived', JSON_OBJECT('actorId', 'u-sophie', 'minutes', 300), '/senior', 0, '2026-11-01 20:00:00'),
  ('n2', 'u-karim', 'newMission', JSON_OBJECT('seniorId', 'u-paul', 'missionId', 'm1', 'date', '2026-11-15T09:45'), '/companion/missions/m1', 0, '2026-11-10 09:00:00');

INSERT INTO chat_messages (id, senior_id, sender, text, payload, created_at) VALUES
  ('c1', 'u-marie', 'ai', 'Hello Marie! What would you like to do this week?', NULL, '2026-11-10 09:00:00');
