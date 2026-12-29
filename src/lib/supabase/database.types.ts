/**
 * Tipos do banco, no mesmo formato do gerador do Supabase.
 * Para regenerar a partir do banco: `npm run db:types`.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      access_logs: {
        Row: {
          id: number;
          user_id: string;
          event: string;
          ip: unknown;
          user_agent: string | null;
          created_at: string;
        };
        Insert: {
          id?: never;
          user_id: string;
          event: string;
          ip?: unknown;
          user_agent?: string | null;
          created_at?: string;
        };
        Update: {
          id?: never;
          user_id?: string;
          event?: string;
          ip?: unknown;
          user_agent?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      marketplace_logs: {
        Row: {
          created_at: string
          direction: string
          duration_ms: number | null
          endpoint: string
          error: string | null
          id: number
          ok: boolean
          organization_id: string
          request_id: string | null
          shop_id: string | null
          status_code: number | null
        }
        Insert: {
          created_at?: string
          direction: string
          duration_ms?: number | null
          endpoint: string
          error?: string | null
          id?: never
          ok: boolean
          organization_id: string
          request_id?: string | null
          shop_id?: string | null
          status_code?: number | null
        }
        Update: {
          created_at?: string
          direction?: string
          duration_ms?: number | null
          endpoint?: string
          error?: string | null
          id?: never
          ok?: boolean
          organization_id?: string
          request_id?: string | null
          shop_id?: string | null
          status_code?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_logs_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "marketplace_shops"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_jobs: {
        Row: {
          attempts: number
          created_at: string
          dedupe_key: string | null
          finished_at: string | null
          id: number
          kind: string
          last_error: string | null
          organization_id: string
          payload: Json
          run_after: string
          shop_id: string
          status: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          dedupe_key?: string | null
          finished_at?: string | null
          id?: never
          kind: string
          last_error?: string | null
          organization_id: string
          payload?: Json
          run_after?: string
          shop_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dedupe_key?: string | null
          finished_at?: string | null
          id?: never
          kind?: string
          last_error?: string | null
          organization_id?: string
          payload?: Json
          run_after?: string
          shop_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_jobs_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "marketplace_shops"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_listings: {
        Row: {
          created_at: string
          external_item_id: string
          external_model_id: string
          external_sku: string | null
          external_price: number | null
          external_stock: number | null
          last_days_sent: number | null
          id: string
          last_price_sent: number | null
          last_stock_sent: number | null
          last_synced_at: string | null
          organization_id: string
          shop_id: string
          status: string
          sync_error: string | null
          title: string | null
          updated_at: string
          variant_id: string | null
        }
        Insert: {
          created_at?: string
          external_item_id: string
          external_model_id?: string
          external_sku?: string | null
          external_price?: number | null
          external_stock?: number | null
          last_days_sent?: number | null
          id?: string
          last_price_sent?: number | null
          last_stock_sent?: number | null
          last_synced_at?: string | null
          organization_id: string
          shop_id: string
          status?: string
          sync_error?: string | null
          title?: string | null
          updated_at?: string
          variant_id?: string | null
        }
        Update: {
          created_at?: string
          external_item_id?: string
          external_model_id?: string
          external_sku?: string | null
          external_price?: number | null
          external_stock?: number | null
          last_days_sent?: number | null
          id?: string
          last_price_sent?: number | null
          last_stock_sent?: number | null
          last_synced_at?: string | null
          organization_id?: string
          shop_id?: string
          status?: string
          sync_error?: string | null
          title?: string | null
          updated_at?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_listings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_listings_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "marketplace_shops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_listings_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_listings_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "variant_availability"
            referencedColumns: ["variant_id"]
          },
        ]
      }
      label_templates: {
        Row: {
          background_path: string | null
          created_at: string
          created_by: string | null
          elements: Json
          height_mm: number
          id: string
          is_default: boolean
          kind: string
          name: string
          organization_id: string
          updated_at: string
          width_mm: number
        }
        Insert: {
          background_path?: string | null
          created_at?: string
          created_by?: string | null
          elements?: Json
          height_mm: number
          id?: string
          is_default?: boolean
          kind: string
          name: string
          organization_id: string
          updated_at?: string
          width_mm: number
        }
        Update: {
          background_path?: string | null
          created_at?: string
          created_by?: string | null
          elements?: Json
          height_mm?: number
          id?: string
          is_default?: boolean
          kind?: string
          name?: string
          organization_id?: string
          updated_at?: string
          width_mm?: number
        }
        Relationships: [
          {
            foreignKeyName: "label_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_boost_items: {
        Row: {
          active: boolean
          created_at: string
          external_item_id: string
          id: string
          last_boosted_at: string | null
          last_error: string | null
          organization_id: string
          position: number
          shop_id: string
          title: string | null
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          external_item_id: string
          id?: string
          last_boosted_at?: string | null
          last_error?: string | null
          organization_id: string
          position?: number
          shop_id: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          external_item_id?: string
          id?: string
          last_boosted_at?: string | null
          last_error?: string | null
          organization_id?: string
          position?: number
          shop_id?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_boost_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_boost_items_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "marketplace_shops"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_categories: {
        Row: {
          category_id: number
          has_children: boolean
          marketplace: Database["public"]["Enums"]["marketplace"]
          name: string
          parent_id: number | null
          path: string
          updated_at: string
        }
        Insert: {
          category_id: number
          has_children?: boolean
          marketplace: Database["public"]["Enums"]["marketplace"]
          name: string
          parent_id?: number | null
          path: string
          updated_at?: string
        }
        Update: {
          category_id?: number
          has_children?: boolean
          marketplace?: Database["public"]["Enums"]["marketplace"]
          name?: string
          parent_id?: number | null
          path?: string
          updated_at?: string
        }
        Relationships: []
      }
      marketplace_publications: {
        Row: {
          attributes: Json
          category_id: number | null
          category_path: string | null
          created_at: string
          created_by: string | null
          description: string
          error: string | null
          external_item_id: string | null
          id: string
          item_status: string
          logistics: Json
          organization_id: string
          product_id: string
          published_at: string | null
          shop_id: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          attributes?: Json
          category_id?: number | null
          category_path?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          error?: string | null
          external_item_id?: string | null
          id?: string
          item_status?: string
          logistics?: Json
          organization_id: string
          product_id: string
          published_at?: string | null
          shop_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          attributes?: Json
          category_id?: number | null
          category_path?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          error?: string | null
          external_item_id?: string | null
          id?: string
          item_status?: string
          logistics?: Json
          organization_id?: string
          product_id?: string
          published_at?: string | null
          shop_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_publications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_publications_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_publications_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "marketplace_shops"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_reply_templates: {
        Row: {
          active: boolean
          body: string
          created_at: string
          id: string
          max_stars: number
          min_stars: number
          organization_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          body: string
          created_at?: string
          id?: string
          max_stars: number
          min_stars: number
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          body?: string
          created_at?: string
          id?: string
          max_stars?: number
          min_stars?: number
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_reply_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_reviews: {
        Row: {
          auto: boolean
          buyer_name: string | null
          comment: string | null
          commented_at: string | null
          created_at: string
          error: string | null
          external_comment_id: string
          external_item_id: string | null
          id: string
          item_title: string | null
          organization_id: string
          rating: number
          replied_at: string | null
          replied_by: string | null
          reply_text: string | null
          shop_id: string
          status: string
          updated_at: string
        }
        Insert: {
          auto?: boolean
          buyer_name?: string | null
          comment?: string | null
          commented_at?: string | null
          created_at?: string
          error?: string | null
          external_comment_id: string
          external_item_id?: string | null
          id?: string
          item_title?: string | null
          organization_id: string
          rating: number
          replied_at?: string | null
          replied_by?: string | null
          reply_text?: string | null
          shop_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          auto?: boolean
          buyer_name?: string | null
          comment?: string | null
          commented_at?: string | null
          created_at?: string
          error?: string | null
          external_comment_id?: string
          external_item_id?: string | null
          id?: string
          item_title?: string | null
          organization_id?: string
          rating?: number
          replied_at?: string | null
          replied_by?: string | null
          reply_text?: string | null
          shop_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_reviews_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_reviews_shop_id_fkey"
            columns: ["shop_id"]
            isOneToOne: false
            referencedRelation: "marketplace_shops"
            referencedColumns: ["id"]
          },
        ]
      }
      marketplace_shops: {
        Row: {
          access_expires_at: string | null
          access_token_secret_id: string | null
          chat_message_enabled: boolean
          chat_template: string | null
          created_at: string
          created_by: string | null
          external_shop_id: string
          id: string
          last_error: string | null
          last_sync_at: string | null
          marketplace: Database["public"]["Enums"]["marketplace"]
          name: string | null
          organization_id: string
          refresh_expires_at: string | null
          refresh_token_secret_id: string | null
          region: string | null
          status: string
          stock_ratio: number
          boost_enabled: boolean
          last_boost_at: string | null
          review_auto_reply: boolean
          review_signature: string | null
          reviews_synced_at: string | null
          orders_synced_until: string | null
          price_sync_enabled: boolean
          ship_mode: string
          updated_at: string
        }
        Insert: {
          access_expires_at?: string | null
          access_token_secret_id?: string | null
          chat_message_enabled?: boolean
          chat_template?: string | null
          created_at?: string
          created_by?: string | null
          external_shop_id: string
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          marketplace: Database["public"]["Enums"]["marketplace"]
          name?: string | null
          organization_id: string
          refresh_expires_at?: string | null
          refresh_token_secret_id?: string | null
          region?: string | null
          status?: string
          stock_ratio?: number
          boost_enabled?: boolean
          last_boost_at?: string | null
          review_auto_reply?: boolean
          review_signature?: string | null
          reviews_synced_at?: string | null
          orders_synced_until?: string | null
          price_sync_enabled?: boolean
          ship_mode?: string
          updated_at?: string
        }
        Update: {
          access_expires_at?: string | null
          access_token_secret_id?: string | null
          chat_message_enabled?: boolean
          chat_template?: string | null
          created_at?: string
          created_by?: string | null
          external_shop_id?: string
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          marketplace?: Database["public"]["Enums"]["marketplace"]
          name?: string | null
          organization_id?: string
          refresh_expires_at?: string | null
          refresh_token_secret_id?: string | null
          region?: string | null
          status?: string
          stock_ratio?: number
          boost_enabled?: boolean
          last_boost_at?: string | null
          review_auto_reply?: boolean
          review_signature?: string | null
          reviews_synced_at?: string | null
          orders_synced_until?: string | null
          price_sync_enabled?: boolean
          ship_mode?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_shops_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_pairings: {
        Row: {
          code: string
          created_at: string
          device_id: string | null
          expires_at: string
          id: string
          linked_at: string | null
          organization_id: string | null
          secret_hash: string
        }
        Insert: {
          code: string
          created_at?: string
          device_id?: string | null
          expires_at?: string
          id?: string
          linked_at?: string | null
          organization_id?: string | null
          secret_hash: string
        }
        Update: {
          code?: string
          created_at?: string
          device_id?: string | null
          expires_at?: string
          id?: string
          linked_at?: string | null
          organization_id?: string | null
          secret_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "tv_pairings_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "tv_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tv_pairings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      tv_devices: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          last_seen_at: string | null
          cast_screen: string | null;
          cast_at: string | null;
          cast_by: string | null;
          name: string
          organization_id: string
          revoked_at: string | null
          show_financials: boolean
          token: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          cast_screen?: string | null;
          cast_at?: string | null;
          cast_by?: string | null;
          name: string
          organization_id: string
          revoked_at?: string | null
          show_financials?: boolean
          token?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          cast_screen?: string | null;
          cast_at?: string | null;
          cast_by?: string | null;
          name?: string
          organization_id?: string
          revoked_at?: string | null
          show_financials?: boolean
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "tv_devices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_settings: {
        Row: {
          monthly_goal: number | null
          organization_id: string
          tv_rotation_seconds: number
          updated_at: string
        }
        Insert: {
          monthly_goal?: number | null
          organization_id: string
          tv_rotation_seconds?: number
          updated_at?: string
        }
        Update: {
          monthly_goal?: number | null
          organization_id?: string
          tv_rotation_seconds?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      payables: {
        Row: {
          amount: number
          category_id: string | null
          created_at: string
          created_by: string | null
          description: string
          due_date: string
          id: string
          notes: string | null
          organization_id: string
          paid_at: string | null
          recurrence: string
          series_id: string | null
          status: string
          supplier_id: string | null
          updated_at: string
        }
        Insert: {
          amount: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          due_date: string
          id?: string
          notes?: string | null
          organization_id: string
          paid_at?: string | null
          recurrence?: string
          series_id?: string | null
          status?: string
          supplier_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string
          id?: string
          notes?: string | null
          organization_id?: string
          paid_at?: string | null
          recurrence?: string
          series_id?: string | null
          status?: string
          supplier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payables_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payables_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payables_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      receivables: {
        Row: {
          channel: Database["public"]["Enums"]["sales_channel"] | null
          created_at: string
          created_by: string | null
          customer_name: string | null
          description: string
          due_date: string
          fee: number
          gross: number
          id: string
          net: number | null
          notes: string | null
          order_id: string | null
          organization_id: string
          payment_method_id: string | null
          received_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          channel?: Database["public"]["Enums"]["sales_channel"] | null
          created_at?: string
          created_by?: string | null
          customer_name?: string | null
          description: string
          due_date: string
          fee?: number
          gross: number
          id?: string
          net?: number | null
          notes?: string | null
          order_id?: string | null
          organization_id: string
          payment_method_id?: string | null
          received_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["sales_channel"] | null
          created_at?: string
          created_by?: string | null
          customer_name?: string | null
          description?: string
          due_date?: string
          fee?: number
          gross?: number
          id?: string
          net?: number | null
          notes?: string | null
          order_id?: string | null
          organization_id?: string
          payment_method_id?: string | null
          received_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "receivables_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivables_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivables_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expense_categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      order_counters: {
        Row: {
          organization_id: string;
          last_number: number;
        };
        Insert: {
          organization_id: string;
          last_number?: number;
        };
        Update: {
          organization_id?: string;
          last_number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_counters_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          finished_at: string | null;
          sla_paused_seconds: number;
          sla_paused_since: string | null;
          sla_due_at: string | null;
          assignee_id: string | null;
          package_number: string | null;
          channel_fee: number | null;
          shipment_arranged_at: string | null;
          external_buyer_id: string | null;
          chat_sent_at: string | null;
          ship_by_at: string | null;
          external_status: string | null;
          shop_id: string | null;
          confirmed_at: string | null;
          id: string;
          organization_id: string;
          number: number;
          channel: Database["public"]["Enums"]["sales_channel"];
          status: Database["public"]["Enums"]["order_status"];
          customer_id: string | null;
          customer_name: string;
          customer_phone: string | null;
          needs_art: boolean;
          due_date: string | null;
          payment_method_id: string | null;
          payment_terms_days: number;
          reorder_of_id: string | null;
          subtotal: number;
          discount: number;
          shipping: number;
          total: number;
          notes: string | null;
          internal_notes: string | null;
          tracking_code: string | null;
          external_id: string | null;
          cancel_reason: string | null;
          quote_valid_until: string | null;
          quote_terms: string | null;
          quote_sent_at: string | null;
          status_changed_at: string;
          approved_at: string | null;
          shipped_at: string | null;
          delivered_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          kind: Database["public"]["Enums"]["order_kind"];
          seller_id: string | null;
          discount_percent: number;
          discount_authorized_by: string | null;
          discount_authorized_at: string | null;
          first_purchase: boolean;
          sold_at: string | null;
        };
        Insert: {
          finished_at?: string | null;
          sla_paused_seconds?: number;
          sla_paused_since?: string | null;
          sla_due_at?: string | null;
          assignee_id?: string | null;
          package_number?: string | null;
          channel_fee?: number | null;
          shipment_arranged_at?: string | null;
          external_buyer_id?: string | null;
          chat_sent_at?: string | null;
          ship_by_at?: string | null;
          external_status?: string | null;
          shop_id?: string | null;
          confirmed_at?: string | null;
          id?: string;
          organization_id: string;
          number?: number;
          channel?: Database["public"]["Enums"]["sales_channel"];
          status?: Database["public"]["Enums"]["order_status"];
          customer_id?: string | null;
          customer_name: string;
          customer_phone?: string | null;
          needs_art?: boolean;
          due_date?: string | null;
          payment_method_id?: string | null;
          payment_terms_days?: number;
          reorder_of_id?: string | null;
          subtotal?: number;
          discount?: number;
          shipping?: number;
          total?: number;
          notes?: string | null;
          internal_notes?: string | null;
          tracking_code?: string | null;
          external_id?: string | null;
          cancel_reason?: string | null;
          quote_valid_until?: string | null;
          quote_terms?: string | null;
          quote_sent_at?: string | null;
          status_changed_at?: string;
          approved_at?: string | null;
          shipped_at?: string | null;
          delivered_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          kind?: Database["public"]["Enums"]["order_kind"];
          seller_id?: string | null;
          discount_percent?: number;
          discount_authorized_by?: string | null;
          discount_authorized_at?: string | null;
          first_purchase?: boolean;
          sold_at?: string | null;
        };
        Update: {
          finished_at?: string | null;
          sla_paused_seconds?: number;
          sla_paused_since?: string | null;
          sla_due_at?: string | null;
          assignee_id?: string | null;
          package_number?: string | null;
          channel_fee?: number | null;
          shipment_arranged_at?: string | null;
          external_buyer_id?: string | null;
          chat_sent_at?: string | null;
          ship_by_at?: string | null;
          external_status?: string | null;
          shop_id?: string | null;
          confirmed_at?: string | null;
          id?: string;
          organization_id?: string;
          number?: number;
          channel?: Database["public"]["Enums"]["sales_channel"];
          status?: Database["public"]["Enums"]["order_status"];
          customer_id?: string | null;
          customer_name?: string;
          customer_phone?: string | null;
          needs_art?: boolean;
          due_date?: string | null;
          payment_method_id?: string | null;
          payment_terms_days?: number;
          reorder_of_id?: string | null;
          subtotal?: number;
          discount?: number;
          shipping?: number;
          total?: number;
          notes?: string | null;
          internal_notes?: string | null;
          tracking_code?: string | null;
          external_id?: string | null;
          cancel_reason?: string | null;
          quote_valid_until?: string | null;
          quote_terms?: string | null;
          quote_sent_at?: string | null;
          status_changed_at?: string;
          approved_at?: string | null;
          shipped_at?: string | null;
          delivered_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
          kind?: Database["public"]["Enums"]["order_kind"];
          seller_id?: string | null;
          discount_percent?: number;
          discount_authorized_by?: string | null;
          discount_authorized_at?: string | null;
          first_purchase?: boolean;
          sold_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "orders_shop_id_fkey";
            columns: ["shop_id"];
            isOneToOne: false;
            referencedRelation: "marketplace_shops";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_payment_method_id_fkey";
            columns: ["payment_method_id"];
            isOneToOne: false;
            referencedRelation: "payment_methods";
            referencedColumns: ["id"];
          },
        ];
      };
      order_invoices: {
        Row: {
          id: string;
          organization_id: string;
          order_id: string;
          access_key: string;
          number: number;
          series: number;
          issued_at: string;
          total: number;
          issuer_document: string;
          storage_path: string;
          status: string;
          sent_at: string | null;
          error: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          order_id: string;
          access_key: string;
          number: number;
          series: number;
          issued_at: string;
          total: number;
          issuer_document: string;
          storage_path: string;
          status?: string;
          sent_at?: string | null;
          error?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          order_id?: string;
          access_key?: string;
          number?: number;
          series?: number;
          issued_at?: string;
          total?: number;
          issuer_document?: string;
          storage_path?: string;
          status?: string;
          sent_at?: string | null;
          error?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      order_returns: {
        Row: {
          id: string;
          organization_id: string;
          order_id: string;
          kind: string;
          reason: string;
          refund_amount: number;
          refund_via: string;
          idempotency_key: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          order_id: string;
          kind: string;
          reason: string;
          refund_amount: number;
          refund_via: string;
          idempotency_key: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          order_id?: string;
          kind?: string;
          reason?: string;
          refund_amount?: number;
          refund_via?: string;
          idempotency_key?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      order_return_items: {
        Row: {
          id: string;
          organization_id: string;
          return_id: string;
          order_item_id: string;
          quantity: number;
          amount: number;
          restocked: boolean;
        };
        Insert: {
          id?: string;
          organization_id: string;
          return_id: string;
          order_item_id: string;
          quantity: number;
          amount: number;
          restocked?: boolean;
        };
        Update: {
          id?: string;
          organization_id?: string;
          return_id?: string;
          order_item_id?: string;
          quantity?: number;
          amount?: number;
          restocked?: boolean;
        };
        Relationships: [];
      };
      sla_settings: {
        Row: {
          organization_id: string;
          hours_mode: string;
          schedule: Json;
          warning_pct: number;
          critical_pct: number;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          organization_id: string;
          hours_mode?: string;
          schedule?: Json;
          warning_pct?: number;
          critical_pct?: number;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          organization_id?: string;
          hours_mode?: string;
          schedule?: Json;
          warning_pct?: number;
          critical_pct?: number;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      api_keys: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          prefix: string;
          key_hash: string;
          scopes: string[];
          last_used_at: string | null;
          revoked_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          prefix: string;
          key_hash: string;
          scopes: string[];
          last_used_at?: string | null;
          revoked_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          prefix?: string;
          key_hash?: string;
          scopes?: string[];
          last_used_at?: string | null;
          revoked_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      api_idempotency: {
        Row: {
          organization_id: string;
          key: string;
          order_id: string | null;
          created_at: string;
        };
        Insert: {
          organization_id: string;
          key: string;
          order_id?: string | null;
          created_at?: string;
        };
        Update: {
          organization_id?: string;
          key?: string;
          order_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      webhook_endpoints: {
        Row: {
          id: string;
          organization_id: string;
          url: string;
          events: string[];
          description: string | null;
          active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          url: string;
          events: string[];
          description?: string | null;
          active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          url?: string;
          events?: string[];
          description?: string | null;
          active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      webhook_secrets: {
        Row: {
          endpoint_id: string;
          organization_id: string;
          secret: string;
          created_at: string;
        };
        Insert: {
          endpoint_id: string;
          organization_id: string;
          secret: string;
          created_at?: string;
        };
        Update: {
          endpoint_id?: string;
          organization_id?: string;
          secret?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      webhook_deliveries: {
        Row: {
          id: number;
          organization_id: string;
          endpoint_id: string;
          event_id: string;
          event: string;
          payload: Json;
          status: string;
          attempts: number;
          claimed_at: string | null;
          run_after: string;
          response_status: number | null;
          last_error: string | null;
          created_at: string;
          delivered_at: string | null;
        };
        Insert: {
          organization_id: string;
          endpoint_id: string;
          event_id?: string;
          event: string;
          payload: Json;
          status?: string;
          attempts?: number;
          claimed_at?: string | null;
          run_after?: string;
          response_status?: number | null;
          last_error?: string | null;
          created_at?: string;
          delivered_at?: string | null;
        };
        Update: {
          organization_id?: string;
          endpoint_id?: string;
          event_id?: string;
          event?: string;
          payload?: Json;
          status?: string;
          attempts?: number;
          claimed_at?: string | null;
          run_after?: string;
          response_status?: number | null;
          last_error?: string | null;
          created_at?: string;
          delivered_at?: string | null;
        };
        Relationships: [];
      };
      file_folders: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      file_assets: {
        Row: {
          id: string;
          organization_id: string;
          folder_id: string | null;
          name: string;
          storage_path: string;
          mime_type: string | null;
          size_bytes: number;
          tags: string[];
          customer_id: string | null;
          order_id: string | null;
          product_id: string | null;
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          folder_id?: string | null;
          name: string;
          storage_path: string;
          mime_type?: string | null;
          size_bytes: number;
          tags?: string[];
          customer_id?: string | null;
          order_id?: string | null;
          product_id?: string | null;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          folder_id?: string | null;
          name?: string;
          storage_path?: string;
          mime_type?: string | null;
          size_bytes?: number;
          tags?: string[];
          customer_id?: string | null;
          order_id?: string | null;
          product_id?: string | null;
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      sla_holidays: {
        Row: {
          id: string;
          organization_id: string;
          day: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          day: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          day?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      sales_settings: {
        Row: {
          organization_id: string;
          seller_max_discount: number;
          manager_max_discount: number;
          require_payment_method: boolean;
          warn_overdue_receivables: boolean;
          tag_first_purchase: boolean;
          warn_incomplete_address: boolean;
          default_note: string | null;
          print_code: string;
          print_product_images: boolean;
          print_item_order: string;
          quote_validity_days: number;
          quote_terms: string | null;
          quote_price_display: string;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          organization_id: string;
          seller_max_discount?: number;
          manager_max_discount?: number;
          require_payment_method?: boolean;
          warn_overdue_receivables?: boolean;
          tag_first_purchase?: boolean;
          warn_incomplete_address?: boolean;
          default_note?: string | null;
          print_code?: string;
          print_product_images?: boolean;
          print_item_order?: string;
          quote_validity_days?: number;
          quote_terms?: string | null;
          quote_price_display?: string;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          organization_id?: string;
          seller_max_discount?: number;
          manager_max_discount?: number;
          require_payment_method?: boolean;
          warn_overdue_receivables?: boolean;
          tag_first_purchase?: boolean;
          warn_incomplete_address?: boolean;
          default_note?: string | null;
          print_code?: string;
          print_product_images?: boolean;
          print_item_order?: string;
          quote_validity_days?: number;
          quote_terms?: string | null;
          quote_price_display?: string;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      discount_authorizations: {
        Row: {
          id: string;
          organization_id: string;
          authorized_by: string;
          max_percent: number;
          expires_at: string;
          used_at: string | null;
          order_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          authorized_by?: string;
          max_percent: number;
          expires_at?: string;
          used_at?: string | null;
          order_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          authorized_by?: string;
          max_percent?: number;
          expires_at?: string;
          used_at?: string | null;
          order_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      order_items: {
        Row: {
          complement: string | null;
          finishing: string | null;
          height_cm: number | null;
          width_cm: number | null;
          id: string;
          organization_id: string;
          order_id: string;
          variant_id: string | null;
          description: string;
          quantity: number;
          unit_price: number;
          stock_state: Database["public"]["Enums"]["order_item_stock"];
          position: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          complement?: string | null;
          finishing?: string | null;
          height_cm?: number | null;
          width_cm?: number | null;
          id?: string;
          organization_id: string;
          order_id: string;
          variant_id?: string | null;
          description: string;
          quantity: number;
          unit_price: number;
          stock_state?: Database["public"]["Enums"]["order_item_stock"];
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          complement?: string | null;
          finishing?: string | null;
          height_cm?: number | null;
          width_cm?: number | null;
          id?: string;
          organization_id?: string;
          order_id?: string;
          variant_id?: string | null;
          description?: string;
          quantity?: number;
          unit_price?: number;
          stock_state?: Database["public"]["Enums"]["order_item_stock"];
          position?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      order_events: {
        Row: {
          id: number;
          organization_id: string;
          order_id: string;
          type: Database["public"]["Enums"]["order_event_type"];
          from_status: Database["public"]["Enums"]["order_status"] | null;
          to_status: Database["public"]["Enums"]["order_status"] | null;
          message: string | null;
          actor_id: string | null;
          actor_label: string | null;
          created_at: string;
          subject_id: string | null;
          attachment_path: string | null;
          attachment_name: string | null;
          attachment_size: number | null;
        };
        Insert: {
          id?: never;
          organization_id: string;
          order_id: string;
          type: Database["public"]["Enums"]["order_event_type"];
          from_status?: Database["public"]["Enums"]["order_status"] | null;
          to_status?: Database["public"]["Enums"]["order_status"] | null;
          message?: string | null;
          actor_id?: string | null;
          actor_label?: string | null;
          created_at?: string;
          subject_id?: string | null;
          attachment_path?: string | null;
          attachment_name?: string | null;
          attachment_size?: number | null;
        };
        Update: {
          id?: never;
          organization_id?: string;
          order_id?: string;
          type?: Database["public"]["Enums"]["order_event_type"];
          from_status?: Database["public"]["Enums"]["order_status"] | null;
          to_status?: Database["public"]["Enums"]["order_status"] | null;
          message?: string | null;
          actor_id?: string | null;
          actor_label?: string | null;
          created_at?: string;
          subject_id?: string | null;
          attachment_path?: string | null;
          attachment_name?: string | null;
          attachment_size?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_events_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_events_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      art_links: {
        Row: {
          id: string;
          organization_id: string;
          order_id: string;
          token: string;
          expires_at: string;
          revoked_at: string | null;
          last_access_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          order_id: string;
          token?: string;
          expires_at?: string;
          revoked_at?: string | null;
          last_access_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          order_id?: string;
          token?: string;
          expires_at?: string;
          revoked_at?: string | null;
          last_access_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "art_links_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "art_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      art_files: {
        Row: {
          id: string;
          organization_id: string;
          order_id: string;
          path: string;
          file_name: string;
          size_bytes: number | null;
          mime_type: string | null;
          note: string | null;
          uploaded_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          order_id: string;
          path: string;
          file_name: string;
          size_bytes?: number | null;
          mime_type?: string | null;
          note?: string | null;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          order_id?: string;
          path?: string;
          file_name?: string;
          size_bytes?: number | null;
          mime_type?: string | null;
          note?: string | null;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "art_files_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "art_files_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      art_versions: {
        Row: {
          id: string;
          organization_id: string;
          order_id: string;
          version: number;
          proof_path: string;
          proof_mime: string;
          final_path: string | null;
          final_name: string | null;
          note: string | null;
          status: Database["public"]["Enums"]["art_version_status"];
          uploaded_by: string | null;
          created_at: string;
          reviewed_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          order_id: string;
          version?: number;
          proof_path: string;
          proof_mime: string;
          final_path?: string | null;
          final_name?: string | null;
          note?: string | null;
          status?: Database["public"]["Enums"]["art_version_status"];
          uploaded_by?: string | null;
          created_at?: string;
          reviewed_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          order_id?: string;
          version?: number;
          proof_path?: string;
          proof_mime?: string;
          final_path?: string | null;
          final_name?: string | null;
          note?: string | null;
          status?: Database["public"]["Enums"]["art_version_status"];
          uploaded_by?: string | null;
          created_at?: string;
          reviewed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "art_versions_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "art_versions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      art_reviews: {
        Row: {
          id: string;
          organization_id: string;
          order_id: string;
          version_id: string;
          decision: string;
          comment: string | null;
          pins: Json;
          reviewer_name: string | null;
          ip: unknown | null;
          user_agent: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          order_id: string;
          version_id: string;
          decision: string;
          comment?: string | null;
          pins?: Json;
          reviewer_name?: string | null;
          ip?: unknown | null;
          user_agent?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          order_id?: string;
          version_id?: string;
          decision?: string;
          comment?: string | null;
          pins?: Json;
          reviewer_name?: string | null;
          ip?: unknown | null;
          user_agent?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "art_reviews_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "art_reviews_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "art_reviews_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "art_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      quote_versions: {
        Row: {
          id: string;
          organization_id: string;
          order_id: string;
          version: number;
          snapshot: Json;
          total: number;
          valid_until: string;
          fingerprint: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          order_id: string;
          version: number;
          snapshot: Json;
          total: number;
          valid_until: string;
          fingerprint: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          order_id?: string;
          version?: number;
          snapshot?: Json;
          total?: number;
          valid_until?: string;
          fingerprint?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quote_versions_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_versions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      quote_links: {
        Row: {
          id: string;
          organization_id: string;
          order_id: string;
          version_id: string;
          token: string;
          expires_at: string;
          revoked_at: string | null;
          last_access_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          order_id: string;
          version_id: string;
          token?: string;
          expires_at: string;
          revoked_at?: string | null;
          last_access_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          order_id?: string;
          version_id?: string;
          token?: string;
          expires_at?: string;
          revoked_at?: string | null;
          last_access_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quote_links_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_links_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_links_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "quote_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      quote_responses: {
        Row: {
          id: string;
          organization_id: string;
          order_id: string;
          version_id: string;
          decision: string;
          comment: string | null;
          responder_name: string;
          ip: unknown | null;
          user_agent: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          order_id: string;
          version_id: string;
          decision: string;
          comment?: string | null;
          responder_name: string;
          ip?: unknown | null;
          user_agent?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          order_id?: string;
          version_id?: string;
          decision?: string;
          comment?: string | null;
          responder_name?: string;
          ip?: unknown | null;
          user_agent?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quote_responses_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_responses_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "quote_responses_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "quote_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: {
          id: string;
          organization_id: string;
          person_type: Database["public"]["Enums"]["person_type"];
          name: string;
          legal_name: string | null;
          document: string | null;
          email: string | null;
          phone: string | null;
          whatsapp: string | null;
          origin: Database["public"]["Enums"]["sales_channel"];
          cep: string | null;
          street: string | null;
          number: string | null;
          complement: string | null;
          district: string | null;
          city: string | null;
          state: string | null;
          notes: string | null;
          active: boolean;
          anonymized_at: string | null;
          tags: string[];
          owner_id: string | null;
          referred_by_customer_id: string | null;
          default_payment_terms_days: number;
          default_discount_pct: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          person_type?: Database["public"]["Enums"]["person_type"];
          name: string;
          legal_name?: string | null;
          document?: string | null;
          email?: string | null;
          phone?: string | null;
          whatsapp?: string | null;
          origin?: Database["public"]["Enums"]["sales_channel"];
          cep?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          district?: string | null;
          city?: string | null;
          state?: string | null;
          notes?: string | null;
          active?: boolean;
          anonymized_at?: string | null;
          tags?: string[];
          owner_id?: string | null;
          referred_by_customer_id?: string | null;
          default_payment_terms_days?: number;
          default_discount_pct?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          person_type?: Database["public"]["Enums"]["person_type"];
          name?: string;
          legal_name?: string | null;
          document?: string | null;
          email?: string | null;
          phone?: string | null;
          whatsapp?: string | null;
          origin?: Database["public"]["Enums"]["sales_channel"];
          cep?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          district?: string | null;
          city?: string | null;
          state?: string | null;
          notes?: string | null;
          active?: boolean;
          anonymized_at?: string | null;
          tags?: string[];
          owner_id?: string | null;
          referred_by_customer_id?: string | null;
          default_payment_terms_days?: number;
          default_discount_pct?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_contacts: {
        Row: {
          id: string;
          organization_id: string;
          customer_id: string;
          name: string;
          role: string | null;
          email: string | null;
          phone: string | null;
          whatsapp: string | null;
          is_primary: boolean;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          customer_id: string;
          name: string;
          role?: string | null;
          email?: string | null;
          phone?: string | null;
          whatsapp?: string | null;
          is_primary?: boolean;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          customer_id?: string;
          name?: string;
          role?: string | null;
          email?: string | null;
          phone?: string | null;
          whatsapp?: string | null;
          is_primary?: boolean;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_contacts_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_notes: {
        Row: {
          id: string;
          organization_id: string;
          customer_id: string;
          contact_id: string | null;
          body: string;
          channel: string | null;
          author_id: string | null;
          created_at: string;
          updated_at: string;
          edited_at: string | null;
        };
        Insert: {
          id?: string;
          organization_id: string;
          customer_id: string;
          contact_id?: string | null;
          body: string;
          channel?: string | null;
          author_id?: string | null;
          created_at?: string;
          updated_at?: string;
          edited_at?: string | null;
        };
        Update: {
          id?: string;
          organization_id?: string;
          customer_id?: string;
          contact_id?: string | null;
          body?: string;
          channel?: string | null;
          author_id?: string | null;
          created_at?: string;
          updated_at?: string;
          edited_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "customer_notes_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_repurchase_forecasts: {
        Row: {
          organization_id: string;
          customer_id: string;
          category_id: string;
          purchases: number;
          avg_interval_days: number;
          last_purchase_on: string;
          next_expected_on: string;
          computed_at: string;
        };
        Insert: {
          organization_id: string;
          customer_id: string;
          category_id: string;
          purchases: number;
          avg_interval_days: number;
          last_purchase_on: string;
          next_expected_on: string;
          computed_at?: string;
        };
        Update: {
          organization_id?: string;
          customer_id?: string;
          category_id?: string;
          purchases?: number;
          avg_interval_days?: number;
          last_purchase_on?: string;
          next_expected_on?: string;
          computed_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_repurchase_forecasts_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_repurchase_forecasts_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_repurchase_forecasts_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      // monetary_score não é lida pela API (grant só nas outras colunas): use a RPC customer_rfv.
      customer_scores: {
        Row: {
          computed_at: string;
          customer_id: string;
          frequency_score: number;
          label: string;
          monetary_score: number;
          organization_id: string;
          recency_score: number;
        };
        Insert: {
          computed_at?: string;
          customer_id: string;
          frequency_score: number;
          label: string;
          monetary_score: number;
          organization_id: string;
          recency_score: number;
        };
        Update: {
          computed_at?: string;
          customer_id?: string;
          frequency_score?: number;
          label?: string;
          monetary_score?: number;
          organization_id?: string;
          recency_score?: number;
        };
        Relationships: [
          {
            foreignKeyName: "customer_scores_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: true;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_scores_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_segments: {
        Row: {
          created_at: string;
          created_by: string | null;
          filters: Json;
          id: string;
          name: string;
          organization_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          filters?: Json;
          id?: string;
          name: string;
          organization_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          filters?: Json;
          id?: string;
          name?: string;
          organization_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_segments_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_segments_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_tasks: {
        Row: {
          id: string;
          organization_id: string;
          customer_id: string;
          contact_id: string | null;
          order_id: string | null;
          product_category_id: string | null;
          kind: string;
          title: string;
          notes: string | null;
          assigned_to: string | null;
          due_at: string;
          status: string;
          source: string;
          created_by: string | null;
          completed_at: string | null;
          completed_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          customer_id: string;
          contact_id?: string | null;
          order_id?: string | null;
          product_category_id?: string | null;
          kind?: string;
          title: string;
          notes?: string | null;
          assigned_to?: string | null;
          due_at: string;
          status?: string;
          source?: string;
          created_by?: string | null;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          customer_id?: string;
          contact_id?: string | null;
          order_id?: string | null;
          product_category_id?: string | null;
          kind?: string;
          title?: string;
          notes?: string | null;
          assigned_to?: string | null;
          due_at?: string;
          status?: string;
          source?: string;
          created_by?: string | null;
          completed_at?: string | null;
          completed_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_tasks_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_tasks_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      crm_settings: {
        Row: {
          organization_id: string;
          quote_expiring_enabled: boolean;
          quote_expiring_days: number;
          post_delivery_enabled: boolean;
          post_delivery_days: number;
          inactive_enabled: boolean;
          inactive_days: number;
          repurchase_enabled: boolean;
          repurchase_days: number;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          organization_id: string;
          quote_expiring_enabled?: boolean;
          quote_expiring_days?: number;
          post_delivery_enabled?: boolean;
          post_delivery_days?: number;
          inactive_enabled?: boolean;
          inactive_days?: number;
          repurchase_enabled?: boolean;
          repurchase_days?: number;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          organization_id?: string;
          quote_expiring_enabled?: boolean;
          quote_expiring_days?: number;
          post_delivery_enabled?: boolean;
          post_delivery_days?: number;
          inactive_enabled?: boolean;
          inactive_days?: number;
          repurchase_enabled?: boolean;
          repurchase_days?: number;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      message_templates: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          channel: string;
          body: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          channel?: string;
          body: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          channel?: string;
          body?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      customer_consents: {
        Row: {
          id: string;
          organization_id: string;
          customer_id: string;
          contact_id: string | null;
          channel: Database["public"]["Enums"]["consent_channel"];
          granted: boolean;
          source: Database["public"]["Enums"]["consent_source"];
          recorded_by: string | null;
          recorded_at: string;
          seq: number;
        };
        Insert: {
          id?: string;
          organization_id: string;
          customer_id: string;
          contact_id?: string | null;
          channel: Database["public"]["Enums"]["consent_channel"];
          granted: boolean;
          source: Database["public"]["Enums"]["consent_source"];
          recorded_by?: string | null;
          recorded_at?: string;
          seq?: never;
        };
        Update: {
          id?: string;
          organization_id?: string;
          customer_id?: string;
          contact_id?: string | null;
          channel?: Database["public"]["Enums"]["consent_channel"];
          granted?: boolean;
          source?: Database["public"]["Enums"]["consent_source"];
          recorded_by?: string | null;
          recorded_at?: string;
          seq?: never;
        };
        Relationships: [
          {
            foreignKeyName: "customer_consents_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_consents_contact_id_fkey";
            columns: ["contact_id"];
            isOneToOne: false;
            referencedRelation: "customer_contacts";
            referencedColumns: ["id"];
          },
        ];
      };
      suppliers: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          legal_name: string | null;
          document: string | null;
          contact_name: string | null;
          email: string | null;
          phone: string | null;
          cep: string | null;
          street: string | null;
          number: string | null;
          complement: string | null;
          district: string | null;
          city: string | null;
          state: string | null;
          notes: string | null;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          legal_name?: string | null;
          document?: string | null;
          contact_name?: string | null;
          email?: string | null;
          phone?: string | null;
          cep?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          district?: string | null;
          city?: string | null;
          state?: string | null;
          notes?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          legal_name?: string | null;
          document?: string | null;
          contact_name?: string | null;
          email?: string | null;
          phone?: string | null;
          cep?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          district?: string | null;
          city?: string | null;
          state?: string | null;
          notes?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "suppliers_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      seller_commissions: {
        Row: {
          created_at: string
          organization_id: string
          rate: number
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          organization_id: string
          rate: number
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          rate?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "seller_commissions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seller_commissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_backups: {
        Row: {
          created_at: string
          created_by: string | null
          error: string | null
          encrypted: boolean
          key_fingerprint: string | null
          finished_at: string | null
          id: string
          kind: string
          offsite_error: string | null
          offsite_status: string | null
          organization_id: string | null
          organization_name: string
          row_counts: Json
          size_bytes: number | null
          status: string
          storage_path: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          error?: string | null
          encrypted?: boolean
          key_fingerprint?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          offsite_error?: string | null
          offsite_status?: string | null
          organization_id?: string | null
          organization_name: string
          row_counts?: Json
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          error?: string | null
          encrypted?: boolean
          key_fingerprint?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          offsite_error?: string | null
          offsite_status?: string | null
          organization_id?: string | null
          organization_name?: string
          row_counts?: Json
          size_bytes?: number | null
          status?: string
          storage_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "platform_backups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_categories_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          id: string;
          organization_id: string;
          category_id: string | null;
          name: string;
          description: string | null;
          fulfillment: Database["public"]["Enums"]["fulfillment_mode"];
          production_days: number;
          ncm: string | null;
          cest: string | null;
          cfop: string | null;
          cfop_other_state: string | null;
          csosn: string | null;
          measure_unit: string;
          origin: number;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          category_id?: string | null;
          name: string;
          description?: string | null;
          fulfillment?: Database["public"]["Enums"]["fulfillment_mode"];
          production_days?: number;
          ncm?: string | null;
          cest?: string | null;
          cfop?: string | null;
          cfop_other_state?: string | null;
          csosn?: string | null;
          measure_unit?: string;
          origin?: number;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          category_id?: string | null;
          name?: string;
          description?: string | null;
          fulfillment?: Database["public"]["Enums"]["fulfillment_mode"];
          production_days?: number;
          ncm?: string | null;
          cest?: string | null;
          cfop?: string | null;
          cfop_other_state?: string | null;
          csosn?: string | null;
          measure_unit?: string;
          origin?: number;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      product_variants: {
        Row: {
          id: string;
          organization_id: string;
          product_id: string;
          sku: string;
          name: string;
          attributes: Json;
          base_price: number;
          min_stock: number;
          weight_g: number | null;
          length_cm: number | null;
          width_cm: number | null;
          height_cm: number | null;
          gtin: string | null;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          product_id: string;
          sku: string;
          name: string;
          attributes?: Json;
          base_price?: number;
          min_stock?: number;
          weight_g?: number | null;
          length_cm?: number | null;
          width_cm?: number | null;
          height_cm?: number | null;
          gtin?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          product_id?: string;
          sku?: string;
          name?: string;
          attributes?: Json;
          base_price?: number;
          min_stock?: number;
          weight_g?: number | null;
          length_cm?: number | null;
          width_cm?: number | null;
          height_cm?: number | null;
          gtin?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_variants_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_images: {
        Row: {
          id: string;
          organization_id: string;
          product_id: string;
          storage_path: string;
          position: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          product_id: string;
          storage_path: string;
          position?: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          product_id?: string;
          storage_path?: string;
          position?: number;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_images_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_images_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      channel_price_rules: {
        Row: {
          organization_id: string;
          channel: Database["public"]["Enums"]["sales_channel"];
          adjustment_pct: number;
          updated_at: string;
        };
        Insert: {
          organization_id: string;
          channel: Database["public"]["Enums"]["sales_channel"];
          adjustment_pct?: number;
          updated_at?: string;
        };
        Update: {
          organization_id?: string;
          channel?: Database["public"]["Enums"]["sales_channel"];
          adjustment_pct?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "channel_price_rules_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      variant_channel_prices: {
        Row: {
          organization_id: string;
          variant_id: string;
          channel: Database["public"]["Enums"]["sales_channel"];
          price: number;
          updated_at: string;
        };
        Insert: {
          organization_id: string;
          variant_id: string;
          channel: Database["public"]["Enums"]["sales_channel"];
          price: number;
          updated_at?: string;
        };
        Update: {
          organization_id?: string;
          variant_id?: string;
          channel?: Database["public"]["Enums"]["sales_channel"];
          price?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "variant_channel_prices_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "variant_channel_prices_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      materials: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          sku: string | null;
          unit: string;
          avg_cost: number;
          min_stock: number;
          supplier_id: string | null;
          notes: string | null;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          sku?: string | null;
          unit: string;
          avg_cost?: number;
          min_stock?: number;
          supplier_id?: string | null;
          notes?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          sku?: string | null;
          unit?: string;
          avg_cost?: number;
          min_stock?: number;
          supplier_id?: string | null;
          notes?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "materials_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "materials_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      bom_items: {
        Row: {
          organization_id: string;
          variant_id: string;
          material_id: string;
          quantity: number;
          waste_pct: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          organization_id: string;
          variant_id: string;
          material_id: string;
          quantity: number;
          waste_pct?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          organization_id?: string;
          variant_id?: string;
          material_id?: string;
          quantity?: number;
          waste_pct?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bom_items_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bom_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bom_items_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_methods: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          kind: string;
          fee_pct: number;
          settlement_days: number;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          kind: string;
          fee_pct?: number;
          settlement_days?: number;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          kind?: string;
          fee_pct?: number;
          settlement_days?: number;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_methods_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_balances: {
        Row: {
          id: string;
          organization_id: string;
          material_id: string | null;
          variant_id: string | null;
          on_hand: number;
          reserved: number;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          material_id?: string | null;
          variant_id?: string | null;
          on_hand?: number;
          reserved?: number;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          material_id?: string | null;
          variant_id?: string | null;
          on_hand?: number;
          reserved?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_balances_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_balances_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_balances_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_movements: {
        Row: {
          cost_at: number | null;
          id: number;
          organization_id: string;
          material_id: string | null;
          variant_id: string | null;
          type: Database["public"]["Enums"]["stock_movement_type"];
          quantity: number;
          unit_cost: number | null;
          reason: string | null;
          previous_balance: number | null;
          final_balance: number | null;
          reference: string | null;
          created_by: string | null;
          created_at: string;
          order_item_id: string | null;
        };
        Insert: {
          cost_at?: number | null;
          id?: never;
          organization_id: string;
          material_id?: string | null;
          variant_id?: string | null;
          type: Database["public"]["Enums"]["stock_movement_type"];
          quantity: number;
          unit_cost?: number | null;
          reason?: string | null;
          previous_balance?: number | null;
          final_balance?: number | null;
          reference?: string | null;
          created_by?: string | null;
          created_at?: string;
          order_item_id?: string | null;
        };
        Update: {
          cost_at?: number | null;
          id?: never;
          organization_id?: string;
          material_id?: string | null;
          variant_id?: string | null;
          type?: Database["public"]["Enums"]["stock_movement_type"];
          quantity?: number;
          unit_cost?: number | null;
          reason?: string | null;
          previous_balance?: number | null;
          final_balance?: number | null;
          reference?: string | null;
          created_by?: string | null;
          created_at?: string;
          order_item_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "stock_movements_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_material_id_fkey";
            columns: ["material_id"];
            isOneToOne: false;
            referencedRelation: "materials";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_movements_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          id: string;
          slug: string;
          name: string;
          is_demo: boolean;
          legal_name: string | null;
          document: string | null;
          phone: string | null;
          cep: string | null;
          street: string | null;
          number: string | null;
          complement: string | null;
          district: string | null;
          city: string | null;
          state: string | null;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          is_demo?: boolean;
          legal_name?: string | null;
          document?: string | null;
          phone?: string | null;
          cep?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          district?: string | null;
          city?: string | null;
          state?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          is_demo?: boolean;
          legal_name?: string | null;
          document?: string | null;
          phone?: string | null;
          cep?: string | null;
          street?: string | null;
          number?: string | null;
          complement?: string | null;
          district?: string | null;
          city?: string | null;
          state?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          username: string;
          full_name: string;
          email: string | null;
          must_change_password: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          username: string;
          full_name: string;
          email?: string | null;
          must_change_password?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          username?: string;
          full_name?: string;
          email?: string | null;
          must_change_password?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      organization_members: {
        Row: {
          organization_id: string;
          user_id: string;
          role_id: string;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          organization_id: string;
          user_id: string;
          role_id: string;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          organization_id?: string;
          user_id?: string;
          role_id?: string;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "organization_members_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "organization_roles";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_roles: {
        Row: {
          id: string;
          organization_id: string;
          name: string;
          description: string | null;
          permissions: string[];
          is_admin: boolean;
          require_mfa: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          name: string;
          description?: string | null;
          permissions?: string[];
          is_admin?: boolean;
          require_mfa?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          organization_id?: string;
          name?: string;
          description?: string | null;
          permissions?: string[];
          is_admin?: boolean;
          require_mfa?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "organization_roles_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_admins: {
        Row: { user_id: string; created_at: string };
        Insert: { user_id: string; created_at?: string };
        Update: { user_id?: string; created_at?: string };
        Relationships: [
          {
            foreignKeyName: "platform_admins_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          id: number;
          organization_id: string | null;
          table_name: string;
          record_id: string | null;
          action: string;
          old_data: Json | null;
          new_data: Json | null;
          changed_fields: string[] | null;
          actor_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: never;
          organization_id?: string | null;
          table_name: string;
          record_id?: string | null;
          action: string;
          old_data?: Json | null;
          new_data?: Json | null;
          changed_fields?: string[] | null;
          actor_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: never;
          organization_id?: string | null;
          table_name?: string;
          record_id?: string | null;
          action?: string;
          old_data?: Json | null;
          new_data?: Json | null;
          changed_fields?: string[] | null;
          actor_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      customer_consent_status: {
        Row: {
          organization_id: string | null;
          customer_id: string | null;
          channel: Database["public"]["Enums"]["consent_channel"] | null;
          granted: boolean | null;
          source: Database["public"]["Enums"]["consent_source"] | null;
          recorded_by: string | null;
          recorded_at: string | null;
        };
        Relationships: [];
      };
      material_stock: {
        Row: {
          material_id: string;
          organization_id: string;
          name: string;
          unit: string;
          avg_cost: number;
          min_stock: number;
          supplier_id: string | null;
          active: boolean;
          on_hand: number;
          reserved: number;
          available: number;
          below_min: boolean;
          suggested_purchase: number;
          stock_value: number;
        };
        Relationships: [];
      };
      variant_availability: {
        Row: {
          variant_id: string;
          organization_id: string;
          product_id: string;
          sku: string;
          fulfillment: Database["public"]["Enums"]["fulfillment_mode"];
          ready_units: number;
          producible_units: number | null;
          bom_items: number;
          available_units: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      inventory_count: {
        Args: { p_material: string | null; p_variant: string | null; p_counted: number; p_reason: string }
        Returns: { previous_balance: number; final_balance: number; difference: number }[]
      }
      anonymize_customer: {
        Args: { p_customer: string }
        Returns: string[]
      }
      replace_bom: {
        Args: { p_variants: string[]; p_items: Json }
        Returns: undefined
      }
      revenue_by_day: {
        Args: { p_org: string; p_from: string }
        Returns: { day: string; total: number; orders: number }[]
      }
      finance_open_totals: {
        Args: { p_org: string; p_today: string }
        Returns: { rec_total: number; rec_late: number; pay_total: number; pay_late: number }[]
      }
      open_order_counts: {
        Args: {
          p_org: string
          p_today: string
          p_statuses: Database["public"]["Enums"]["order_status"][]
        }
        Returns: {
          status: Database["public"]["Enums"]["order_status"]
          total: number
          due_today: number
          late: number
        }[]
      }
      team_ranking: {
        Args: { p_org: string; p_from: string; p_to: string }
        Returns: {
          user_id: string | null
          sales: number | null
          orders: number | null
          last_sale_at: string | null
          produced: number | null
        }[]
      }
      marketplace_refresh_lock: {
        Args: { p_shop: string }
        Returns: boolean
      }
      marketplace_refresh_unlock: {
        Args: { p_shop: string }
        Returns: undefined
      }
      marketplace_save_tokens: {
        Args: { p_shop: string; p_access: string; p_refresh: string; p_access_expires: string; p_refresh_expires: string }
        Returns: undefined
      }
      marketplace_get_tokens: {
        Args: { p_shop: string }
        Returns: { access_token: string | null; refresh_token: string | null; access_expires_at: string | null; refresh_expires_at: string | null }[]
      }
      marketplace_forget_tokens: {
        Args: { p_shop: string }
        Returns: undefined
      }
      marketplace_enqueue: {
        Args: { p_shop: string; p_kind: string; p_payload?: Json; p_dedupe?: string | null; p_run_after?: string }
        Returns: number | null
      }
      marketplace_claim_jobs: {
        Args: { p_limit?: number }
        Returns: Database["public"]["Tables"]["marketplace_jobs"]["Row"][]
      }
      marketplace_upsert_order: {
        Args: { p_shop: string; p_order: Json }
        Returns: string | null
      }
      marketplace_upsert_listings: {
        Args: { p_shop: string; p_items: Json; p_complete?: boolean }
        Returns: number
      }
      marketplace_listing_targets: {
        Args: { p_shop: string }
        Returns: {
          listing_id: string
          external_item_id: string
          external_model_id: string
          stock: number | null
          price: number
          production_days: number
          last_stock_sent: number | null
          last_price_sent: number | null
          last_days_sent: number | null
          skip_reason: string | null
        }[]
      }
      marketplace_publication_payload: {
        Args: { p_publication: string }
        Returns: Json
      }
      backup_tables: { Args: never; Returns: string[] };
      marketing_shop_settings: {
        Args: {
          p_shop: string
          p_boost_enabled: boolean
          p_review_auto_reply: boolean
          p_review_signature: string | null
        }
        Returns: undefined
      }
      marketplace_finish_job: {
        Args: { p_job: number; p_ok: boolean; p_error?: string | null }
        Returns: undefined
      }
      tv_cast: {
        Args: { p_device: string; p_screen: string | null };
        Returns: undefined;
      };
      tv_cast_targets: {
        Args: { p_org: string };
        Returns: {
          id: string;
          name: string;
          last_seen_at: string | null;
          cast_screen: string | null;
          revoked: boolean;
        }[];
      };
      tv_command: { Args: { p_token: string }; Returns: Json };
      tv_snapshot: {
        Args: { p_token: string }
        Returns: Json
      }
      finance_product_margin: {
        Args: { p_from: string; p_org: string; p_to: string }
        Returns: {
          fees: number
          margin: number
          material_cost: number
          product_name: string
          quantity: number
          revenue: number
          sku: string
          variant_id: string
          variant_name: string
        }[]
      }
      finance_cash_flow: {
        Args: { p_from: string; p_org: string; p_to: string }
        Returns: {
          day: string
          paid: number
          received: number
          to_pay: number
          to_receive: number
        }[]
      }
      finance_dre: {
        Args: { p_from: string; p_org: string; p_to: string }
        Returns: {
          expenses: number
          fees: number
          gross_revenue: number
          material_cost: number
          month: string
          result: number
        }[]
      }
      change_order_status: {
        Args: { p_order: string; p_status: Database["public"]["Enums"]["order_status"]; p_note?: string | null };
        Returns: undefined;
      };
      create_order: {
        Args: {
          p_org: string;
          p_status: Database["public"]["Enums"]["order_status"];
          p_fields: Json;
          p_items: Json;
          p_authorization?: string;
        };
        Returns: string;
      };
      update_order: {
        Args: { p_order: string; p_fields: Json; p_items: Json; p_authorization?: string };
        Returns: undefined;
      };
      save_order_items: {
        Args: { p_order: string; p_items: Json };
        Returns: undefined;
      };
      return_sale: {
        Args: { p_order: string; p_items: Json; p_reason: string; p_key: string };
        Returns: string;
      };
      cancel_sale: {
        Args: { p_order: string; p_reason: string; p_key: string };
        Returns: string;
      };
      sla_report: {
        Args: { p_org: string; p_from: string; p_to: string };
        Returns: Json;
      };
      set_order_assignee: {
        Args: { p_order: string; p_user: string | null };
        Returns: undefined;
      };
      api_create_order: {
        Args: { p_org: string; p_fields: Json; p_items: Json; p_idempotency_key?: string };
        Returns: string;
      };
      webhook_claim: {
        Args: { p_limit?: number };
        Returns: {
          id: number;
          endpoint_id: string;
          url: string;
          secret: string;
          event: string;
          event_id: string;
          payload: Json;
          attempts: number;
        }[];
      };
      webhook_finish: {
        Args: { p_id: number; p_ok: boolean; p_status?: number; p_error?: string };
        Returns: undefined;
      };
      webhook_retry: {
        Args: { p_id: number };
        Returns: undefined;
      };
      file_storage_usage: {
        Args: { p_org: string };
        Returns: { total_bytes: number; file_count: number }[];
      };
      platform_file_usage: {
        Args: never;
        Returns: { organization_id: string; total_bytes: number; file_count: number }[];
      };
      order_audit: {
        Args: { p_order: string };
        Returns: {
          id: number;
          table_name: string;
          action: string;
          changed_fields: string[] | null;
          old_data: Json | null;
          new_data: Json | null;
          actor_id: string | null;
          created_at: string;
        }[];
      };
      sales_report: {
        Args: {
          p_org: string;
          p_from: string;
          p_to: string;
          p_group?: string;
          p_channel?: string | null;
          p_status?: string | null;
          p_seller?: string | null;
          p_customer?: string | null;
        };
        Returns: Json;
      };
      customer_overdue: {
        Args: { p_customer: string };
        Returns: { overdue_count: number; overdue_total: number; oldest_due: string | null }[];
      };
      customer_rfv: {
        Args: { p_customer: string };
        Returns: {
          computed_at: string;
          frequency_score: number;
          label: string;
          monetary_score: number | null;
          recency_score: number;
        }[];
      };
      customer_summary: {
        Args: { p_customer: string };
        Returns: {
          orders_count: number;
          total_bought: number;
          avg_ticket: number;
          last_purchase_at: string | null;
          open_quotes: number;
          overdue_count: number | null;
          overdue_total: number | null;
          oldest_due: string | null;
        }[];
      };
      customer_timeline: {
        Args: {
          p_customer: string;
          p_before_at?: string;
          p_before_key?: string;
          p_limit?: number;
        };
        Returns: {
          at: string;
          key: string;
          kind: string;
          order_id: string | null;
          order_number: number | null;
          order_status: Database["public"]["Enums"]["order_status"] | null;
          event_type: string | null;
          from_status: Database["public"]["Enums"]["order_status"] | null;
          to_status: Database["public"]["Enums"]["order_status"] | null;
          message: string | null;
          actor_id: string | null;
          actor_label: string | null;
          note_id: string | null;
          contact_id: string | null;
          consent_channel: Database["public"]["Enums"]["consent_channel"] | null;
          consent_granted: boolean | null;
          edited: boolean;
        }[];
      };
      segment_export: {
        Args: {
          p_org: string;
          p_filters: Json;
          p_channel: string;
          p_only_consented?: boolean;
          p_segment?: string;
        };
        Returns: Json;
      };
      segment_preview: {
        Args: { p_org: string; p_filters: Json; p_limit?: number };
        Returns: {
          total_count: number;
          customer_id: string;
          name: string;
          city: string | null;
          state: string | null;
          tags: string[];
          owner_id: string | null;
          orders_count: number;
          last_purchase_at: string | null;
          total_bought: number | null;
          consent_whatsapp: boolean | null;
          consent_email: boolean | null;
          consent_sms: boolean | null;
        }[];
      };
      create_sale: {
        Args: {
          p_org: string;
          p_fields: Json;
          p_items: Json;
          p_paid?: boolean;
          p_authorization?: string;
        };
        Returns: string;
      };
      rate_limit_blocked: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      rate_limit_reset: {
        Args: { p_key: string };
        Returns: undefined;
      };
      rate_limit_hit: {
        Args: { p_key: string; p_limit: number; p_window_seconds: number };
        Returns: boolean;
      };
      art_link_state: { Args: { p_token: string }; Returns: Json };
      send_quote: { Args: { p_order: string }; Returns: Json };
      quote_status: { Args: { p_order: string }; Returns: string | null };
      quote_link_view: { Args: { p_token: string }; Returns: Json };
      respond_quote: {
        Args: {
          p_token: string;
          p_decision: string;
          p_comment: string | null;
          p_name: string;
          p_ip: unknown;
          p_user_agent: string | null;
        };
        Returns: string;
      };
      resolve_art_link: {
        Args: { p_token: string };
        Returns: { link_id: string; organization_id: string; order_id: string }[];
      };
      register_client_art_file: {
        Args: {
          p_token: string;
          p_path: string;
          p_file_name: string;
          p_size: number;
          p_mime: string;
          p_note: string | null;
        };
        Returns: string;
      };
      submit_art_review: {
        Args: {
          p_token: string;
          p_version_id: string;
          p_decision: string;
          p_comment: string | null;
          p_pins: Json;
          p_reviewer_name: string | null;
          p_ip: unknown;
          p_user_agent: string | null;
        };
        Returns: undefined;
      };
      variant_price: {
        Args: { p_variant: string; p_channel: Database["public"]["Enums"]["sales_channel"] };
        Returns: number;
      };
      consume_bom: {
        Args: { p_variant: string; p_quantity: number; p_reference?: string | null };
        Returns: number;
      };
    };
    Enums: {
      consent_channel: "whatsapp" | "email" | "sms";
      consent_source: "balcao" | "formulario" | "whatsapp" | "importacao" | "outro";
      marketplace: "shopee";
      order_status:
        | "orcamento"
        | "novo"
        | "aguardando_arte"
        | "arte_em_criacao"
        | "aguardando_aprovacao"
        | "aprovado"
        | "em_impressao"
        | "acabamento"
        | "expedicao"
        | "enviado"
        | "entregue"
        | "cancelado"
        | "vendido";
      order_item_stock: "livre" | "reservado" | "baixado";
      art_version_status: "pendente" | "aprovada" | "alteracao" | "substituida";
      order_event_type:
        | "criado"
        | "status"
        | "comentario"
        | "link_arte"
        | "arquivo_cliente"
        | "prova"
        | "arte_aprovada"
        | "alteracao_pedida"
        | "arte_final"
        | "desconto_autorizado"
        | "devolucao"
        | "responsavel"
        | "proposta_enviada"
        | "proposta_aceita"
        | "proposta_ajuste";
      order_kind: "producao" | "venda";
      sales_channel: "balcao" | "shopee" | "whatsapp";
      person_type: "pf" | "pj";
      fulfillment_mode: "sob_encomenda" | "pronta_entrega";
      stock_movement_type: "entrada" | "saida" | "ajuste" | "perda" | "consumo" | "reserva" | "liberacao";
    };
    CompositeTypes: { [_ in never]: never };
  };
};
