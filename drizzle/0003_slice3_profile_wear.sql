CREATE TYPE "public"."contrast_level" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "public"."facial_hair" AS ENUM('clean_shaven', 'stubble', 'beard', 'moustache');--> statement-breakpoint
CREATE TYPE "public"."fit_feedback" AS ENUM('just_right', 'too_tight', 'too_loose', 'too_boxy', 'too_short', 'too_long');--> statement-breakpoint
CREATE TYPE "public"."fit_preference" AS ENUM('tailored', 'relaxed', 'boxy', 'editorial');--> statement-breakpoint
CREATE TYPE "public"."outfit_slot" AS ENUM('hat', 'layer', 'top', 'drape', 'bottom', 'shoes', 'socks');--> statement-breakpoint
CREATE TYPE "public"."style_weight_source" AS ENUM('default', 'user', 'council');--> statement-breakpoint
CREATE TYPE "public"."skin_undertone" AS ENUM('warm', 'cool', 'neutral', 'olive', 'not_sure');--> statement-breakpoint
CREATE TYPE "public"."wear_outcome" AS ENUM('wore_no_edits', 'kept', 'swapped_top', 'changed_shoes');--> statement-breakpoint
CREATE TABLE "body_profiles" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"height_cm" real,
	"chest_cm" real,
	"waist_cm" real,
	"hip_seat_cm" real,
	"shoulder_width_cm" real,
	"inseam_cm" real,
	"neck_cm" real,
	"arm_length_cm" real,
	"hairstyle" text,
	"facial_hair" "facial_hair",
	"skin_undertone" "skin_undertone" DEFAULT 'not_sure' NOT NULL,
	"contrast_level" "contrast_level",
	"fit_preference" "fit_preference" DEFAULT 'relaxed' NOT NULL,
	"home_city" text,
	"home_lat" double precision,
	"home_lon" double precision,
	"measured_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "body_profiles_single_row" CHECK ("body_profiles"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "style_weights" (
	"key" text PRIMARY KEY NOT NULL,
	"value" real NOT NULL,
	"source" "style_weight_source" DEFAULT 'user' NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wear_log_items" (
	"wear_log_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"slot" "outfit_slot" NOT NULL,
	"rejected" boolean DEFAULT false NOT NULL,
	"fit_feedback" "fit_feedback",
	CONSTRAINT "wear_log_items_wear_log_id_item_id_pk" PRIMARY KEY("wear_log_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "wear_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"worn_on" timestamp with time zone DEFAULT now() NOT NULL,
	"occasion" "occasion_band",
	"outcome" "wear_outcome" NOT NULL,
	"weather_ignored" boolean DEFAULT false NOT NULL,
	"mirror_photo_path" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weather_snapshots" (
	"location_key" text PRIMARY KEY NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"forecast" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wear_log_items" ADD CONSTRAINT "wear_log_items_wear_log_id_wear_logs_id_fk" FOREIGN KEY ("wear_log_id") REFERENCES "public"."wear_logs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wear_log_items" ADD CONSTRAINT "wear_log_items_item_id_wardrobe_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."wardrobe_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wear_log_items_item_idx" ON "wear_log_items" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "wear_logs_worn_on_idx" ON "wear_logs" USING btree ("worn_on");