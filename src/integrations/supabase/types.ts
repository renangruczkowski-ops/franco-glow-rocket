export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string;
          actor_user_id: string;
          after_data: Json | null;
          before_data: Json | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: number;
          ip: unknown;
          ip_hash: string | null;
          reason: string | null;
          request_id: string | null;
          user_agent: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_user_id: string;
          after_data?: Json | null;
          before_data?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: never;
          ip?: unknown;
          ip_hash?: string | null;
          reason?: string | null;
          request_id?: string | null;
          user_agent?: string | null;
        };
        Update: {
          action?: string;
          actor_user_id?: string;
          after_data?: Json | null;
          before_data?: Json | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string;
          id?: never;
          ip?: unknown;
          ip_hash?: string | null;
          reason?: string | null;
          request_id?: string | null;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      admin_bootstrap_allowlist: {
        Row: {
          claimed_at: string | null;
          claimed_by: string | null;
          created_at: string;
          email: string;
          intended_role: Database["public"]["Enums"]["app_role"];
        };
        ComputedFields: never;
        Insert: {
          claimed_at?: string | null;
          claimed_by?: string | null;
          created_at?: string;
          email: string;
          intended_role?: Database["public"]["Enums"]["app_role"];
        };
        Update: {
          claimed_at?: string | null;
          claimed_by?: string | null;
          created_at?: string;
          email?: string;
          intended_role?: Database["public"]["Enums"]["app_role"];
        };
        Relationships: [];
      };
      analytics_events: {
        Row: {
          created_at: string;
          device: string | null;
          element: string | null;
          entity_id: string | null;
          entity_type: string | null;
          environment: string;
          event: string;
          id: string;
          metadata: NonNullable<Json>;
          page: string | null;
          referrer: string | null;
          session_id: string | null;
          user_id: string | null;
          utm_campaign: string | null;
          utm_medium: string | null;
          utm_source: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          device?: string | null;
          element?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          environment?: string;
          event: string;
          id?: string;
          metadata?: NonNullable<Json>;
          page?: string | null;
          referrer?: string | null;
          session_id?: string | null;
          user_id?: string | null;
          utm_campaign?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
        };
        Update: {
          created_at?: string;
          device?: string | null;
          element?: string | null;
          entity_id?: string | null;
          entity_type?: string | null;
          environment?: string;
          event?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          page?: string | null;
          referrer?: string | null;
          session_id?: string | null;
          user_id?: string | null;
          utm_campaign?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
        };
        Relationships: [];
      };
      api_integrations: {
        Row: {
          display_name: string;
          environment: string;
          id: string;
          last_checked_at: string | null;
          last_error: string | null;
          markup_basis_points: number;
          notes: string | null;
          provider: string;
          rate_limit_per_minute: number;
          secret_alias: string | null;
          status: string;
          timeout_ms: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          display_name: string;
          environment?: string;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          markup_basis_points?: number;
          notes?: string | null;
          provider: string;
          rate_limit_per_minute?: number;
          secret_alias?: string | null;
          status?: string;
          timeout_ms?: number;
          updated_at?: string;
        };
        Update: {
          display_name?: string;
          environment?: string;
          id?: string;
          last_checked_at?: string | null;
          last_error?: string | null;
          markup_basis_points?: number;
          notes?: string | null;
          provider?: string;
          rate_limit_per_minute?: number;
          secret_alias?: string | null;
          status?: string;
          timeout_ms?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      asaas_controlled_preparations: {
        Row: {
          actor_id: string;
          amount_cents: number;
          authorization_note: string;
          authorized_at: string;
          buyer_id: string;
          cancelled_at: string | null;
          idempotency_key: string;
          order_id: string;
          product_id: number;
          quantity: number;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id: string;
          amount_cents: number;
          authorization_note: string;
          authorized_at?: string;
          buyer_id: string;
          cancelled_at?: string | null;
          idempotency_key: string;
          order_id: string;
          product_id: number;
          quantity: number;
          status?: string;
        };
        Update: {
          actor_id?: string;
          amount_cents?: number;
          authorization_note?: string;
          authorized_at?: string;
          buyer_id?: string;
          cancelled_at?: string | null;
          idempotency_key?: string;
          order_id?: string;
          product_id?: number;
          quantity?: number;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "asaas_controlled_preparations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      asaas_sandbox_tests: {
        Row: {
          asaas_payment_id: string | null;
          confirm_count: number;
          confirmed_at: string | null;
          created_at: string;
          created_by: string;
          id: string;
          provider_status: string | null;
          status: string;
          value_cents: number;
        };
        ComputedFields: never;
        Insert: {
          asaas_payment_id?: string | null;
          confirm_count?: number;
          confirmed_at?: string | null;
          created_at?: string;
          created_by: string;
          id?: string;
          provider_status?: string | null;
          status?: string;
          value_cents: number;
        };
        Update: {
          asaas_payment_id?: string | null;
          confirm_count?: number;
          confirmed_at?: string | null;
          created_at?: string;
          created_by?: string;
          id?: string;
          provider_status?: string | null;
          status?: string;
          value_cents?: number;
        };
        Relationships: [];
      };
      asaas_sandbox_webhook_log: {
        Row: {
          event_id: string | null;
          event_type: string | null;
          id: number;
          outcome: string;
          payment_id: string | null;
          received_at: string;
        };
        ComputedFields: never;
        Insert: {
          event_id?: string | null;
          event_type?: string | null;
          id?: number;
          outcome: string;
          payment_id?: string | null;
          received_at?: string;
        };
        Update: {
          event_id?: string | null;
          event_type?: string | null;
          id?: number;
          outcome?: string;
          payment_id?: string | null;
          received_at?: string;
        };
        Relationships: [];
      };
      asaas_scheduler_config: {
        Row: {
          bearer_token: string;
          enabled: boolean;
          endpoint: string;
          id: boolean;
        };
        ComputedFields: never;
        Insert: {
          bearer_token: string;
          enabled?: boolean;
          endpoint: string;
          id?: boolean;
        };
        Update: {
          bearer_token?: string;
          enabled?: boolean;
          endpoint?: string;
          id?: boolean;
        };
        Relationships: [];
      };
      benefit_milestones: {
        Row: {
          active: boolean;
          created_at: string;
          id: string;
          image_url: string | null;
          name: string;
          reward_description: string;
          sort_order: number;
          threshold_cents: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          name: string;
          reward_description: string;
          sort_order?: number;
          threshold_cents: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          name?: string;
          reward_description?: string;
          sort_order?: number;
          threshold_cents?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      benefit_tiers: {
        Row: {
          active: boolean;
          color_token: string;
          created_at: string;
          description: string;
          id: string;
          image_url: string | null;
          name: string;
          sort_order: number;
          threshold_cents: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          color_token?: string;
          created_at?: string;
          description?: string;
          id?: string;
          image_url?: string | null;
          name: string;
          sort_order?: number;
          threshold_cents: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          color_token?: string;
          created_at?: string;
          description?: string;
          id?: string;
          image_url?: string | null;
          name?: string;
          sort_order?: number;
          threshold_cents?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      binance_payments: {
        Row: {
          brl_cents: number;
          checkout_url: string | null;
          created_at: string;
          expires_at: string | null;
          failure_reason: string | null;
          id: string;
          kind: string;
          merchant_trade_no: string;
          order_id: string | null;
          prepay_id: string | null;
          provider_status: string | null;
          qr_content: string | null;
          qrcode_link: string | null;
          rate_brl_per_usdt: number;
          status: string;
          topup_id: string | null;
          updated_at: string;
          usdt_amount: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          brl_cents: number;
          checkout_url?: string | null;
          created_at?: string;
          expires_at?: string | null;
          failure_reason?: string | null;
          id?: string;
          kind: string;
          merchant_trade_no: string;
          order_id?: string | null;
          prepay_id?: string | null;
          provider_status?: string | null;
          qr_content?: string | null;
          qrcode_link?: string | null;
          rate_brl_per_usdt: number;
          status?: string;
          topup_id?: string | null;
          updated_at?: string;
          usdt_amount: number;
          user_id: string;
        };
        Update: {
          brl_cents?: number;
          checkout_url?: string | null;
          created_at?: string;
          expires_at?: string | null;
          failure_reason?: string | null;
          id?: string;
          kind?: string;
          merchant_trade_no?: string;
          order_id?: string | null;
          prepay_id?: string | null;
          provider_status?: string | null;
          qr_content?: string | null;
          qrcode_link?: string | null;
          rate_brl_per_usdt?: number;
          status?: string;
          topup_id?: string | null;
          updated_at?: string;
          usdt_amount?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      bm_stock: {
        Row: {
          asset_type: string;
          category: string | null;
          created_at: string;
          details: NonNullable<Json>;
          id: string;
          info: string;
          notion_page_id: string | null;
          notion_synced_at: string | null;
          offer_of_day: boolean;
          price_cents: number | null;
          promo_ends_at: string | null;
          promo_price_cents: number | null;
          sale_mode: Database["public"]["Enums"]["bm_sale_mode"];
          slug: string;
          sort_order: number;
          status: string;
          tier: number | null;
          title: string;
          updated_at: string;
          verified: boolean;
          visible: boolean;
          year: number | null;
        };
        ComputedFields: never;
        Insert: {
          asset_type?: string;
          category?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          id?: string;
          info?: string;
          notion_page_id?: string | null;
          notion_synced_at?: string | null;
          offer_of_day?: boolean;
          price_cents?: number | null;
          promo_ends_at?: string | null;
          promo_price_cents?: number | null;
          sale_mode: Database["public"]["Enums"]["bm_sale_mode"];
          slug: string;
          sort_order?: number;
          status?: string;
          tier?: number | null;
          title: string;
          updated_at?: string;
          verified?: boolean;
          visible?: boolean;
          year?: number | null;
        };
        Update: {
          asset_type?: string;
          category?: string | null;
          created_at?: string;
          details?: NonNullable<Json>;
          id?: string;
          info?: string;
          notion_page_id?: string | null;
          notion_synced_at?: string | null;
          offer_of_day?: boolean;
          price_cents?: number | null;
          promo_ends_at?: string | null;
          promo_price_cents?: number | null;
          sale_mode?: Database["public"]["Enums"]["bm_sale_mode"];
          slug?: string;
          sort_order?: number;
          status?: string;
          tier?: number | null;
          title?: string;
          updated_at?: string;
          verified?: boolean;
          visible?: boolean;
          year?: number | null;
        };
        Relationships: [];
      };
      bm_stock_delivery: {
        Row: {
          admin_invite_url: string;
          bm_external_id: string;
          bm_name: string;
          bm_stock_id: string;
          created_at: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admin_invite_url: string;
          bm_external_id: string;
          bm_name: string;
          bm_stock_id: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          admin_invite_url?: string;
          bm_external_id?: string;
          bm_name?: string;
          bm_stock_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bm_stock_delivery_bm_stock_id_fkey";
            columns: ["bm_stock_id"];
            isOneToOne: true;
            referencedRelation: "bm_stock";
            referencedColumns: ["id"];
          },
        ];
      };
      clonezin_purchases: {
        Row: {
          actor: string | null;
          attempts: number;
          created_at: string;
          id: string;
          imported_at: string | null;
          last_error: string | null;
          order_id: string | null;
          product_id: number;
          quantity: number;
          status: string;
          transaction_id: string;
          units: Json | null;
        };
        ComputedFields: never;
        Insert: {
          actor?: string | null;
          attempts?: number;
          created_at?: string;
          id?: string;
          imported_at?: string | null;
          last_error?: string | null;
          order_id?: string | null;
          product_id: number;
          quantity: number;
          status?: string;
          transaction_id: string;
          units?: Json | null;
        };
        Update: {
          actor?: string | null;
          attempts?: number;
          created_at?: string;
          id?: string;
          imported_at?: string | null;
          last_error?: string | null;
          order_id?: string | null;
          product_id?: number;
          quantity?: number;
          status?: string;
          transaction_id?: string;
          units?: Json | null;
        };
        Relationships: [];
      };
      coupon_product_rules: {
        Row: {
          coupon_id: string;
          created_at: string;
          discount_cents_per_unit: number;
          id: string;
          product_id: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          coupon_id: string;
          created_at?: string;
          discount_cents_per_unit: number;
          id?: string;
          product_id: number;
          updated_at?: string;
        };
        Update: {
          coupon_id?: string;
          created_at?: string;
          discount_cents_per_unit?: number;
          id?: string;
          product_id?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coupon_product_rules_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coupon_product_rules_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      coupon_redemptions: {
        Row: {
          coupon_id: string;
          created_at: string;
          discount_cents: number;
          id: string;
          order_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          coupon_id: string;
          created_at?: string;
          discount_cents: number;
          id?: string;
          order_id: string;
          user_id: string;
        };
        Update: {
          coupon_id?: string;
          created_at?: string;
          discount_cents?: number;
          id?: string;
          order_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "coupon_redemptions_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "coupon_redemptions_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      coupons: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          description: string;
          discount_kind: string;
          discount_value: number;
          eligibility_groups: string[];
          eligible_category_ids: string[];
          expires_at: string | null;
          id: string;
          max_uses: number | null;
          max_uses_per_user: number;
          maximum_discount_cents: number | null;
          minimum_order_cents: number;
          restricted_user_id: string | null;
          starts_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          description?: string;
          discount_kind: string;
          discount_value: number;
          eligibility_groups?: string[];
          eligible_category_ids?: string[];
          expires_at?: string | null;
          id?: string;
          max_uses?: number | null;
          max_uses_per_user?: number;
          maximum_discount_cents?: number | null;
          minimum_order_cents?: number;
          restricted_user_id?: string | null;
          starts_at?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          description?: string;
          discount_kind?: string;
          discount_value?: number;
          eligibility_groups?: string[];
          eligible_category_ids?: string[];
          expires_at?: string | null;
          id?: string;
          max_uses?: number | null;
          max_uses_per_user?: number;
          maximum_discount_cents?: number | null;
          minimum_order_cents?: number;
          restricted_user_id?: string | null;
          starts_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      customer_identity: {
        Row: {
          cnpj: string | null;
          company_name: string | null;
          confirmed_at: string | null;
          created_at: string;
          person_type: string;
          rep_cpf: string | null;
          rep_declared_at: string | null;
          rep_name: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          cnpj?: string | null;
          company_name?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          person_type?: string;
          rep_cpf?: string | null;
          rep_declared_at?: string | null;
          rep_name?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          cnpj?: string | null;
          company_name?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
          person_type?: string;
          rep_cpf?: string | null;
          rep_declared_at?: string | null;
          rep_name?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      customer_menu_items: {
        Row: {
          active: boolean;
          created_at: string;
          icon_key: string;
          id: string;
          label: string;
          route: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          icon_key: string;
          id?: string;
          label: string;
          route: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          icon_key?: string;
          id?: string;
          label?: string;
          route?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      customer_notes: {
        Row: {
          author_user_id: string;
          body: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_user_id: string;
          body: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          author_user_id?: string;
          body?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      customer_preferences: {
        Row: {
          email_marketing: boolean;
          email_orders: boolean;
          product_alerts: boolean;
          updated_at: string;
          user_id: string;
          whatsapp_updates: boolean;
        };
        ComputedFields: never;
        Insert: {
          email_marketing?: boolean;
          email_orders?: boolean;
          product_alerts?: boolean;
          updated_at?: string;
          user_id: string;
          whatsapp_updates?: boolean;
        };
        Update: {
          email_marketing?: boolean;
          email_orders?: boolean;
          product_alerts?: boolean;
          updated_at?: string;
          user_id?: string;
          whatsapp_updates?: boolean;
        };
        Relationships: [];
      };
      customer_tags: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          tag: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          tag: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          tag?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      delivery_format_models: {
        Row: {
          created_at: string;
          created_by: string | null;
          fields: NonNullable<Json>;
          id: string;
          name: string;
          separator: string;
          unit_separator: string | null;
          unit_type: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          fields: NonNullable<Json>;
          id?: string;
          name: string;
          separator: string;
          unit_separator?: string | null;
          unit_type?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          fields?: NonNullable<Json>;
          id?: string;
          name?: string;
          separator?: string;
          unit_separator?: string | null;
          unit_type?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      faq_entries: {
        Row: {
          active: boolean;
          answer: string;
          category: string;
          created_at: string;
          id: string;
          question: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          answer: string;
          category?: string;
          created_at?: string;
          id?: string;
          question: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          answer?: string;
          category?: string;
          created_at?: string;
          id?: string;
          question?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      favorites: {
        Row: {
          created_at: string;
          product_id: number;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          product_id: number;
          user_id: string;
        };
        Update: {
          created_at?: string;
          product_id?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "favorites_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      finance_approvers: {
        Row: {
          created_at: string;
          daily_limit_cents: number;
          environments: string[];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          daily_limit_cents?: number;
          environments?: string[];
          user_id: string;
        };
        Update: {
          created_at?: string;
          daily_limit_cents?: number;
          environments?: string[];
          user_id?: string;
        };
        Relationships: [];
      };
      finance_controls: {
        Row: {
          dual_approval_threshold_cents: number;
          id: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          dual_approval_threshold_cents?: number;
          id?: number;
          updated_at?: string;
        };
        Update: {
          dual_approval_threshold_cents?: number;
          id?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      home_hero_banners: {
        Row: {
          active: boolean;
          body: string;
          category_slug: string;
          created_at: string;
          cta_label: string;
          eyebrow: string;
          id: string;
          image_url: string | null;
          sort_order: number;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          body?: string;
          category_slug?: string;
          created_at?: string;
          cta_label?: string;
          eyebrow: string;
          id?: string;
          image_url?: string | null;
          sort_order?: number;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          active?: boolean;
          body?: string;
          category_slug?: string;
          created_at?: string;
          cta_label?: string;
          eyebrow?: string;
          id?: string;
          image_url?: string | null;
          sort_order?: number;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      integration_logs: {
        Row: {
          created_at: string;
          duration_ms: number | null;
          environment: string;
          id: string;
          integration_id: string | null;
          message: string | null;
          operation: string;
          outcome: string;
          provider: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          duration_ms?: number | null;
          environment?: string;
          id?: string;
          integration_id?: string | null;
          message?: string | null;
          operation: string;
          outcome: string;
          provider: string;
        };
        Update: {
          created_at?: string;
          duration_ms?: number | null;
          environment?: string;
          id?: string;
          integration_id?: string | null;
          message?: string | null;
          operation?: string;
          outcome?: string;
          provider?: string;
        };
        Relationships: [
          {
            foreignKeyName: "integration_logs_integration_id_fkey";
            columns: ["integration_id"];
            isOneToOne: false;
            referencedRelation: "api_integrations";
            referencedColumns: ["id"];
          },
        ];
      };
      internal_control_records: {
        Row: {
          archived_at: string | null;
          batch_label: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          identifier: string | null;
          inventory_item_id: string | null;
          name: string;
          notes: string | null;
          platform: string | null;
          product_id: number | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          batch_label?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          identifier?: string | null;
          inventory_item_id?: string | null;
          name?: string;
          notes?: string | null;
          platform?: string | null;
          product_id?: number | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          batch_label?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          identifier?: string | null;
          inventory_item_id?: string | null;
          name?: string;
          notes?: string | null;
          platform?: string | null;
          product_id?: number | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      inventory_batches: {
        Row: {
          created_at: string;
          created_by: string;
          environment: string;
          id: string;
          label: string;
          link_generated_on: string | null;
          product_id: number;
          source: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          environment?: string;
          id?: string;
          label: string;
          link_generated_on?: string | null;
          product_id: number;
          source?: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          environment?: string;
          id?: string;
          label?: string;
          link_generated_on?: string | null;
          product_id?: number;
          source?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_batches_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_items: {
        Row: {
          batch_id: string;
          created_at: string;
          delivered_at: string | null;
          fingerprint: string;
          id: string;
          product_id: number;
          reserved_until: string | null;
          secret_payload: NonNullable<Json>;
          sold_order_item_id: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id: string;
          created_at?: string;
          delivered_at?: string | null;
          fingerprint: string;
          id?: string;
          product_id: number;
          reserved_until?: string | null;
          secret_payload: NonNullable<Json>;
          sold_order_item_id?: string | null;
          status?: string;
        };
        Update: {
          batch_id?: string;
          created_at?: string;
          delivered_at?: string | null;
          fingerprint?: string;
          id?: string;
          product_id?: number;
          reserved_until?: string | null;
          secret_payload?: NonNullable<Json>;
          sold_order_item_id?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_items_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "inventory_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_items_sold_order_item_id_fkey";
            columns: ["sold_order_item_id"];
            isOneToOne: false;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_movements: {
        Row: {
          actor_user_id: string | null;
          batch_id: string | null;
          created_at: string;
          from_status: string | null;
          id: string;
          inventory_item_id: string;
          order_id: string | null;
          product_id: number;
          reason: string | null;
          to_status: string;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          batch_id?: string | null;
          created_at?: string;
          from_status?: string | null;
          id?: string;
          inventory_item_id: string;
          order_id?: string | null;
          product_id: number;
          reason?: string | null;
          to_status: string;
        };
        Update: {
          actor_user_id?: string | null;
          batch_id?: string | null;
          created_at?: string;
          from_status?: string | null;
          id?: string;
          inventory_item_id?: string;
          order_id?: string | null;
          product_id?: number;
          reason?: string | null;
          to_status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_movements_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "inventory_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_inventory_item_id_fkey";
            columns: ["inventory_item_id"];
            isOneToOne: false;
            referencedRelation: "inventory_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_reservations: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          inventory_item_id: string;
          order_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at: string;
          id?: string;
          inventory_item_id: string;
          order_id: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          inventory_item_id?: string;
          order_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_reservations_inventory_item_id_fkey";
            columns: ["inventory_item_id"];
            isOneToOne: true;
            referencedRelation: "inventory_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_reservations_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      ip_block_rules: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string;
          expires_at: string | null;
          id: string;
          ip_hash: string;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          created_by: string;
          expires_at?: string | null;
          id?: string;
          ip_hash: string;
          reason: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          created_by?: string;
          expires_at?: string | null;
          id?: string;
          ip_hash?: string;
          reason?: string;
        };
        Relationships: [];
      };
      loyalty_points_ledger: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string;
          environment: string;
          id: string;
          kind: string;
          points: number;
          reference_id: string | null;
          reference_type: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          environment?: string;
          id?: string;
          kind?: string;
          points: number;
          reference_id?: string | null;
          reference_type?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          environment?: string;
          id?: string;
          kind?: string;
          points?: number;
          reference_id?: string | null;
          reference_type?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          kind: string;
          link: string | null;
          read_at: string | null;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          link?: string | null;
          read_at?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          link?: string | null;
          read_at?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      notion_sync_conflicts: {
        Row: {
          bm_stock_id: string | null;
          created_at: string;
          id: string;
          notion_page_id: string | null;
          notion_title: string | null;
          payload: NonNullable<Json>;
          reason: string;
          resolved: boolean;
          resolved_at: string | null;
          resolved_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          bm_stock_id?: string | null;
          created_at?: string;
          id?: string;
          notion_page_id?: string | null;
          notion_title?: string | null;
          payload?: NonNullable<Json>;
          reason: string;
          resolved?: boolean;
          resolved_at?: string | null;
          resolved_by?: string | null;
        };
        Update: {
          bm_stock_id?: string | null;
          created_at?: string;
          id?: string;
          notion_page_id?: string | null;
          notion_title?: string | null;
          payload?: NonNullable<Json>;
          reason?: string;
          resolved?: boolean;
          resolved_at?: string | null;
          resolved_by?: string | null;
        };
        Relationships: [];
      };
      notion_sync_items: {
        Row: {
          available: boolean;
          category: string | null;
          first_seen_at: string;
          id: string;
          info: string;
          last_synced_at: string;
          missing_since: string | null;
          moved_at: string | null;
          moved_bm_stock_id: string | null;
          moved_by: string | null;
          notion_page_id: string;
          price_cents: number | null;
          sold_at: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          available?: boolean;
          category?: string | null;
          first_seen_at?: string;
          id?: string;
          info?: string;
          last_synced_at?: string;
          missing_since?: string | null;
          moved_at?: string | null;
          moved_bm_stock_id?: string | null;
          moved_by?: string | null;
          notion_page_id: string;
          price_cents?: number | null;
          sold_at?: string | null;
          title: string;
        };
        Update: {
          available?: boolean;
          category?: string | null;
          first_seen_at?: string;
          id?: string;
          info?: string;
          last_synced_at?: string;
          missing_since?: string | null;
          moved_at?: string | null;
          moved_bm_stock_id?: string | null;
          moved_by?: string | null;
          notion_page_id?: string;
          price_cents?: number | null;
          sold_at?: string | null;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notion_sync_items_moved_bm_stock_id_fkey";
            columns: ["moved_bm_stock_id"];
            isOneToOne: false;
            referencedRelation: "bm_stock";
            referencedColumns: ["id"];
          },
        ];
      };
      notion_sync_runs: {
        Row: {
          actor_user_id: string | null;
          added: number;
          conflicts: number;
          error: string | null;
          finished_at: string | null;
          id: string;
          removed: number;
          started_at: string;
          status: string;
          summary: NonNullable<Json>;
          trigger_kind: string;
          updated: number;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          added?: number;
          conflicts?: number;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          removed?: number;
          started_at?: string;
          status?: string;
          summary?: NonNullable<Json>;
          trigger_kind: string;
          updated?: number;
        };
        Update: {
          actor_user_id?: string | null;
          added?: number;
          conflicts?: number;
          error?: string | null;
          finished_at?: string | null;
          id?: string;
          removed?: number;
          started_at?: string;
          status?: string;
          summary?: NonNullable<Json>;
          trigger_kind?: string;
          updated?: number;
        };
        Relationships: [];
      };
      ops_alert_state: {
        Row: {
          key: string;
          updated_at: string;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          updated_at?: string;
          value?: NonNullable<Json>;
        };
        Update: {
          key?: string;
          updated_at?: string;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      order_events: {
        Row: {
          actor_user_id: string | null;
          created_at: string;
          description: string | null;
          event_type: string;
          from_status: string | null;
          id: string;
          order_id: string;
          to_status: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          created_at?: string;
          description?: string | null;
          event_type: string;
          from_status?: string | null;
          id?: string;
          order_id: string;
          to_status?: string | null;
        };
        Update: {
          actor_user_id?: string | null;
          created_at?: string;
          description?: string | null;
          event_type?: string;
          from_status?: string | null;
          id?: string;
          order_id?: string;
          to_status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      order_item_deliveries: {
        Row: {
          available_at: string | null;
          created_at: string;
          delivered_at: string | null;
          delivery_reference: string | null;
          environment: string;
          id: string;
          inventory_item_id: string | null;
          order_item_id: string;
          secure_payload: Json | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          available_at?: string | null;
          created_at?: string;
          delivered_at?: string | null;
          delivery_reference?: string | null;
          environment?: string;
          id?: string;
          inventory_item_id?: string | null;
          order_item_id: string;
          secure_payload?: Json | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          available_at?: string | null;
          created_at?: string;
          delivered_at?: string | null;
          delivery_reference?: string | null;
          environment?: string;
          id?: string;
          inventory_item_id?: string | null;
          order_item_id?: string;
          secure_payload?: Json | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_item_deliveries_inventory_item_id_fkey";
            columns: ["inventory_item_id"];
            isOneToOne: false;
            referencedRelation: "inventory_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_item_deliveries_order_item_id_fkey";
            columns: ["order_item_id"];
            isOneToOne: true;
            referencedRelation: "order_items";
            referencedColumns: ["id"];
          },
        ];
      };
      order_items: {
        Row: {
          created_at: string;
          discount_cents: number;
          eligibility_group: string | null;
          id: string;
          order_id: string;
          product_description: string;
          product_id: number | null;
          product_name: string;
          quantity: number;
          total_cents: number;
          unit_price_cents: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          discount_cents?: number;
          eligibility_group?: string | null;
          id?: string;
          order_id: string;
          product_description?: string;
          product_id?: number | null;
          product_name: string;
          quantity: number;
          total_cents: number;
          unit_price_cents: number;
        };
        Update: {
          created_at?: string;
          discount_cents?: number;
          eligibility_group?: string | null;
          id?: string;
          order_id?: string;
          product_description?: string;
          product_id?: number | null;
          product_name?: string;
          quantity?: number;
          total_cents?: number;
          unit_price_cents?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_items_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          benefit_snapshot: NonNullable<Json>;
          coupon_id: string | null;
          created_at: string;
          discount_cents: number;
          environment: string;
          id: string;
          idempotency_key: string | null;
          loyalty_eligible_cents: number;
          order_number: number;
          paid_at: string | null;
          payment_method: string | null;
          payment_status: string;
          status: string;
          subtotal_cents: number;
          total_cents: number;
          updated_at: string;
          user_id: string;
          wallet_promo_used_cents: number;
          wallet_real_used_cents: number;
        };
        ComputedFields: never;
        Insert: {
          benefit_snapshot?: NonNullable<Json>;
          coupon_id?: string | null;
          created_at?: string;
          discount_cents?: number;
          environment?: string;
          id?: string;
          idempotency_key?: string | null;
          loyalty_eligible_cents?: number;
          order_number?: never;
          paid_at?: string | null;
          payment_method?: string | null;
          payment_status?: string;
          status?: string;
          subtotal_cents: number;
          total_cents: number;
          updated_at?: string;
          user_id: string;
          wallet_promo_used_cents?: number;
          wallet_real_used_cents?: number;
        };
        Update: {
          benefit_snapshot?: NonNullable<Json>;
          coupon_id?: string | null;
          created_at?: string;
          discount_cents?: number;
          environment?: string;
          id?: string;
          idempotency_key?: string | null;
          loyalty_eligible_cents?: number;
          order_number?: never;
          paid_at?: string | null;
          payment_method?: string | null;
          payment_status?: string;
          status?: string;
          subtotal_cents?: number;
          total_cents?: number;
          updated_at?: string;
          user_id?: string;
          wallet_promo_used_cents?: number;
          wallet_real_used_cents?: number;
        };
        Relationships: [
          {
            foreignKeyName: "orders_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "coupons";
            referencedColumns: ["id"];
          },
        ];
      };
      partners: {
        Row: {
          banner_url: string | null;
          benefits: NonNullable<Json>;
          buy_url: string | null;
          coupon: string | null;
          created_at: string;
          description: string | null;
          download_url: string | null;
          eyebrow: string | null;
          faq: NonNullable<Json>;
          headline: string | null;
          id: string;
          logo_url: string | null;
          name: string;
          partner_url: string | null;
          slug: string;
          sort_order: number;
          status: string;
          trial_url: string | null;
          tutorial_videos: NonNullable<Json>;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          banner_url?: string | null;
          benefits?: NonNullable<Json>;
          buy_url?: string | null;
          coupon?: string | null;
          created_at?: string;
          description?: string | null;
          download_url?: string | null;
          eyebrow?: string | null;
          faq?: NonNullable<Json>;
          headline?: string | null;
          id?: string;
          logo_url?: string | null;
          name: string;
          partner_url?: string | null;
          slug: string;
          sort_order?: number;
          status?: string;
          trial_url?: string | null;
          tutorial_videos?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          banner_url?: string | null;
          benefits?: NonNullable<Json>;
          buy_url?: string | null;
          coupon?: string | null;
          created_at?: string;
          description?: string | null;
          download_url?: string | null;
          eyebrow?: string | null;
          faq?: NonNullable<Json>;
          headline?: string | null;
          id?: string;
          logo_url?: string | null;
          name?: string;
          partner_url?: string | null;
          slug?: string;
          sort_order?: number;
          status?: string;
          trial_url?: string | null;
          tutorial_videos?: NonNullable<Json>;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      payment_attempts: {
        Row: {
          amount_cents: number;
          created_at: string;
          environment: string;
          external_reference: string | null;
          failure_reason: string | null;
          id: string;
          method: string;
          order_id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents?: number;
          created_at?: string;
          environment?: string;
          external_reference?: string | null;
          failure_reason?: string | null;
          id?: string;
          method: string;
          order_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          created_at?: string;
          environment?: string;
          external_reference?: string | null;
          failure_reason?: string | null;
          id?: string;
          method?: string;
          order_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_attempts_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_methods: {
        Row: {
          code: string;
          created_at: string;
          enabled: boolean;
          gateway_configured: boolean;
          id: string;
          maximum_cents: number | null;
          minimum_cents: number;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          enabled?: boolean;
          gateway_configured?: boolean;
          id?: string;
          maximum_cents?: number | null;
          minimum_cents?: number;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          enabled?: boolean;
          gateway_configured?: boolean;
          id?: string;
          maximum_cents?: number | null;
          minimum_cents?: number;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      payment_webhook_events: {
        Row: {
          environment: string;
          error_message: string | null;
          event_id: string;
          id: string;
          payload_hash: string;
          processed_at: string | null;
          provider: string;
          received_at: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          environment: string;
          error_message?: string | null;
          event_id: string;
          id?: string;
          payload_hash: string;
          processed_at?: string | null;
          provider: string;
          received_at?: string;
          status?: string;
        };
        Update: {
          environment?: string;
          error_message?: string | null;
          event_id?: string;
          id?: string;
          payload_hash?: string;
          processed_at?: string | null;
          provider?: string;
          received_at?: string;
          status?: string;
        };
        Relationships: [];
      };
      product_categories: {
        Row: {
          active: boolean;
          created_at: string;
          description: string | null;
          icon_key: string | null;
          id: string;
          name: string;
          previous_slugs: string[];
          slug: string;
          sort_order: number;
          updated_at: string;
          visible: boolean;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          description?: string | null;
          icon_key?: string | null;
          id?: string;
          name: string;
          previous_slugs?: string[];
          slug: string;
          sort_order?: number;
          updated_at?: string;
          visible?: boolean;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          description?: string | null;
          icon_key?: string | null;
          id?: string;
          name?: string;
          previous_slugs?: string[];
          slug?: string;
          sort_order?: number;
          updated_at?: string;
          visible?: boolean;
        };
        Relationships: [];
      };
      product_delivery_formats: {
        Row: {
          confirmed: boolean;
          fields: NonNullable<Json>;
          product_id: number;
          separator: string;
          unit_separator: string | null;
          unit_type: string | null;
          updated_at: string;
          updated_by: string | null;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          confirmed?: boolean;
          fields: NonNullable<Json>;
          product_id: number;
          separator: string;
          unit_separator?: string | null;
          unit_type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Update: {
          confirmed?: boolean;
          fields?: NonNullable<Json>;
          product_id?: number;
          separator?: string;
          unit_separator?: string | null;
          unit_type?: string | null;
          updated_at?: string;
          updated_by?: string | null;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "product_delivery_formats_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: true;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_images: {
        Row: {
          alt_text: string;
          created_at: string;
          id: string;
          product_id: number;
          sort_order: number;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          alt_text?: string;
          created_at?: string;
          id?: string;
          product_id: number;
          sort_order?: number;
          url: string;
        };
        Update: {
          alt_text?: string;
          created_at?: string;
          id?: string;
          product_id?: number;
          sort_order?: number;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_images_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_questions: {
        Row: {
          answer: string | null;
          answered_at: string | null;
          answered_by: string | null;
          created_at: string;
          id: string;
          product_id: number;
          question: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          answer?: string | null;
          answered_at?: string | null;
          answered_by?: string | null;
          created_at?: string;
          id?: string;
          product_id: number;
          question: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          answer?: string | null;
          answered_at?: string | null;
          answered_by?: string | null;
          created_at?: string;
          id?: string;
          product_id?: number;
          question?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_questions_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      product_reviews: {
        Row: {
          comment: string;
          created_at: string;
          id: string;
          moderated_at: string | null;
          moderated_by: string | null;
          moderation_note: string | null;
          order_id: string;
          product_id: number;
          rating: number;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          comment?: string;
          created_at?: string;
          id?: string;
          moderated_at?: string | null;
          moderated_by?: string | null;
          moderation_note?: string | null;
          order_id: string;
          product_id: number;
          rating: number;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          comment?: string;
          created_at?: string;
          id?: string;
          moderated_at?: string | null;
          moderated_by?: string | null;
          moderation_note?: string | null;
          order_id?: string;
          product_id?: number;
          rating?: number;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_reviews_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "product_reviews_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          active: boolean;
          archived_at: string | null;
          attributes: NonNullable<Json>;
          category: string;
          category_id: string | null;
          compare_at_cents: number | null;
          cost_cents: number | null;
          created_at: string;
          deleted_at: string | null;
          delivery_type: string;
          description: string;
          eligibility_group: string | null;
          gallery: string[];
          id: number;
          is_sandbox: boolean;
          name: string;
          platform: string;
          points_per_unit: number;
          price_cents: number;
          promo_ends_at: string | null;
          promo_price_cents: number | null;
          promo_starts_at: string | null;
          sku: string | null;
          slug: string | null;
          source_kind: string;
          source_type: string;
          stock: number;
          tags: string[];
          updated_at: string;
          visible: boolean;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          archived_at?: string | null;
          attributes?: NonNullable<Json>;
          category: string;
          category_id?: string | null;
          compare_at_cents?: number | null;
          cost_cents?: number | null;
          created_at?: string;
          deleted_at?: string | null;
          delivery_type?: string;
          description?: string;
          eligibility_group?: string | null;
          gallery?: string[];
          id?: number;
          is_sandbox?: boolean;
          name: string;
          platform: string;
          points_per_unit?: number;
          price_cents: number;
          promo_ends_at?: string | null;
          promo_price_cents?: number | null;
          promo_starts_at?: string | null;
          sku?: string | null;
          slug?: string | null;
          source_kind?: string;
          source_type?: string;
          stock?: number;
          tags?: string[];
          updated_at?: string;
          visible?: boolean;
        };
        Update: {
          active?: boolean;
          archived_at?: string | null;
          attributes?: NonNullable<Json>;
          category?: string;
          category_id?: string | null;
          compare_at_cents?: number | null;
          cost_cents?: number | null;
          created_at?: string;
          deleted_at?: string | null;
          delivery_type?: string;
          description?: string;
          eligibility_group?: string | null;
          gallery?: string[];
          id?: number;
          is_sandbox?: boolean;
          name?: string;
          platform?: string;
          points_per_unit?: number;
          price_cents?: number;
          promo_ends_at?: string | null;
          promo_price_cents?: number | null;
          promo_starts_at?: string | null;
          sku?: string | null;
          slug?: string | null;
          source_kind?: string;
          source_type?: string;
          stock?: number;
          tags?: string[];
          updated_at?: string;
          visible?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "product_categories";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          account_status: string;
          avatar_url: string | null;
          blocked_at: string | null;
          blocked_reason: string | null;
          cpf: string | null;
          created_at: string;
          display_name: string | null;
          email: string;
          id: string;
          is_qa_account: boolean;
          phone: string;
          referral_code: string | null;
          updated_at: string;
          user_id: string;
          username: string;
        };
        ComputedFields: never;
        Insert: {
          account_status?: string;
          avatar_url?: string | null;
          blocked_at?: string | null;
          blocked_reason?: string | null;
          cpf?: string | null;
          created_at?: string;
          display_name?: string | null;
          email: string;
          id?: string;
          is_qa_account?: boolean;
          phone: string;
          referral_code?: string | null;
          updated_at?: string;
          user_id: string;
          username: string;
        };
        Update: {
          account_status?: string;
          avatar_url?: string | null;
          blocked_at?: string | null;
          blocked_reason?: string | null;
          cpf?: string | null;
          created_at?: string;
          display_name?: string | null;
          email?: string;
          id?: string;
          is_qa_account?: boolean;
          phone?: string;
          referral_code?: string | null;
          updated_at?: string;
          user_id?: string;
          username?: string;
        };
        Relationships: [];
      };
      promotional_banners: {
        Row: {
          active: boolean;
          created_at: string;
          cta_label: string;
          description: string;
          destination: string;
          ends_at: string | null;
          eyebrow: string;
          id: string;
          sort_order: number;
          starts_at: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          cta_label?: string;
          description?: string;
          destination?: string;
          ends_at?: string | null;
          eyebrow?: string;
          id?: string;
          sort_order?: number;
          starts_at?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          cta_label?: string;
          description?: string;
          destination?: string;
          ends_at?: string | null;
          eyebrow?: string;
          id?: string;
          sort_order?: number;
          starts_at?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      proxy_connection_tests: {
        Row: {
          created_at: string;
          error: string | null;
          error_code: string | null;
          exit_ip: string | null;
          id: string;
          latency_ms: number | null;
          ok: boolean;
          owner_id: string;
          protocol: string | null;
          subscription_id: string;
          supplier_proxy_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          error?: string | null;
          error_code?: string | null;
          exit_ip?: string | null;
          id?: string;
          latency_ms?: number | null;
          ok: boolean;
          owner_id: string;
          protocol?: string | null;
          subscription_id: string;
          supplier_proxy_id: string;
        };
        Update: {
          created_at?: string;
          error?: string | null;
          error_code?: string | null;
          exit_ip?: string | null;
          id?: string;
          latency_ms?: number | null;
          ok?: boolean;
          owner_id?: string;
          protocol?: string | null;
          subscription_id?: string;
          supplier_proxy_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proxy_connection_tests_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "proxy_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      proxy_credentials: {
        Row: {
          ciphertext: string;
          created_at: string;
          id: string;
          iv: string;
          key_version: number;
          owner_id: string;
          subscription_id: string;
          supplier_proxy_id: string;
        };
        ComputedFields: never;
        Insert: {
          ciphertext: string;
          created_at?: string;
          id?: string;
          iv: string;
          key_version?: number;
          owner_id: string;
          subscription_id: string;
          supplier_proxy_id: string;
        };
        Update: {
          ciphertext?: string;
          created_at?: string;
          id?: string;
          iv?: string;
          key_version?: number;
          owner_id?: string;
          subscription_id?: string;
          supplier_proxy_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proxy_credentials_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "proxy_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      proxy_fulfillment_events: {
        Row: {
          actor_user_id: string | null;
          created_at: string;
          from_state: string | null;
          fulfillment_id: string;
          id: string;
          reason: string | null;
          to_state: string;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          created_at?: string;
          from_state?: string | null;
          fulfillment_id: string;
          id?: string;
          reason?: string | null;
          to_state: string;
        };
        Update: {
          actor_user_id?: string | null;
          created_at?: string;
          from_state?: string | null;
          fulfillment_id?: string;
          id?: string;
          reason?: string | null;
          to_state?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proxy_fulfillment_events_fulfillment_id_fkey";
            columns: ["fulfillment_id"];
            isOneToOne: false;
            referencedRelation: "proxy_fulfillments";
            referencedColumns: ["id"];
          },
        ];
      };
      proxy_fulfillments: {
        Row: {
          amount_cents: number;
          attempt_count: number;
          created_at: string;
          id: string;
          idempotency_key: string;
          in_flight_since: string | null;
          is_qa: boolean;
          last_error: string | null;
          last_error_code: string | null;
          owner_id: string;
          payment_method: string | null;
          payment_reference: string | null;
          request_payload: Json | null;
          state: string;
          subscription_id: string;
          supplier_order_uuid: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          attempt_count?: number;
          created_at?: string;
          id?: string;
          idempotency_key: string;
          in_flight_since?: string | null;
          is_qa?: boolean;
          last_error?: string | null;
          last_error_code?: string | null;
          owner_id: string;
          payment_method?: string | null;
          payment_reference?: string | null;
          request_payload?: Json | null;
          state?: string;
          subscription_id: string;
          supplier_order_uuid?: string | null;
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          attempt_count?: number;
          created_at?: string;
          id?: string;
          idempotency_key?: string;
          in_flight_since?: string | null;
          is_qa?: boolean;
          last_error?: string | null;
          last_error_code?: string | null;
          owner_id?: string;
          payment_method?: string | null;
          payment_reference?: string | null;
          request_payload?: Json | null;
          state?: string;
          subscription_id?: string;
          supplier_order_uuid?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proxy_fulfillments_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: true;
            referencedRelation: "proxy_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      proxy_ip_assignments: {
        Row: {
          assigned_from: string;
          assigned_until: string | null;
          created_at: string;
          id: string;
          ip: unknown;
          owner_id: string;
          port: number | null;
          revoked_at: string | null;
          subscription_id: string;
          supplier_proxy_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_from?: string;
          assigned_until?: string | null;
          created_at?: string;
          id?: string;
          ip?: unknown;
          owner_id: string;
          port?: number | null;
          revoked_at?: string | null;
          subscription_id: string;
          supplier_proxy_id: string;
        };
        Update: {
          assigned_from?: string;
          assigned_until?: string | null;
          created_at?: string;
          id?: string;
          ip?: unknown;
          owner_id?: string;
          port?: number | null;
          revoked_at?: string | null;
          subscription_id?: string;
          supplier_proxy_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proxy_ip_assignments_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "proxy_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      proxy_plans: {
        Row: {
          active: boolean;
          allowed_purposes: string[];
          code: string;
          created_at: string;
          currency: string;
          cycle_days: number;
          default_devices: number;
          description: string;
          device_options: NonNullable<Json>;
          featured: boolean;
          id: string;
          is_qa: boolean;
          locations: string[];
          max_quantity: number;
          min_quantity: number;
          options: NonNullable<Json>;
          price_cents: number | null;
          price_source: string;
          product_kind: string;
          protocol_options: NonNullable<Json>;
          protocols: string[];
          public_name: string;
          quantity_step: number;
          quick_quantities: number[];
          recommended_purpose: string | null;
          renewal_enabled: boolean;
          replacement_policy: string;
          short_description: string;
          sort_order: number;
          supplier_cost_cents: number | null;
          supplier_sku: string | null;
          supplier_slug: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          allowed_purposes?: string[];
          code: string;
          created_at?: string;
          currency?: string;
          cycle_days?: number;
          default_devices?: number;
          description?: string;
          device_options?: NonNullable<Json>;
          featured?: boolean;
          id?: string;
          is_qa?: boolean;
          locations?: string[];
          max_quantity?: number;
          min_quantity?: number;
          options?: NonNullable<Json>;
          price_cents?: number | null;
          price_source?: string;
          product_kind?: string;
          protocol_options?: NonNullable<Json>;
          protocols?: string[];
          public_name: string;
          quantity_step?: number;
          quick_quantities?: number[];
          recommended_purpose?: string | null;
          renewal_enabled?: boolean;
          replacement_policy?: string;
          short_description?: string;
          sort_order?: number;
          supplier_cost_cents?: number | null;
          supplier_sku?: string | null;
          supplier_slug?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          allowed_purposes?: string[];
          code?: string;
          created_at?: string;
          currency?: string;
          cycle_days?: number;
          default_devices?: number;
          description?: string;
          device_options?: NonNullable<Json>;
          featured?: boolean;
          id?: string;
          is_qa?: boolean;
          locations?: string[];
          max_quantity?: number;
          min_quantity?: number;
          options?: NonNullable<Json>;
          price_cents?: number | null;
          price_source?: string;
          product_kind?: string;
          protocol_options?: NonNullable<Json>;
          protocols?: string[];
          public_name?: string;
          quantity_step?: number;
          quick_quantities?: number[];
          recommended_purpose?: string | null;
          renewal_enabled?: boolean;
          replacement_policy?: string;
          short_description?: string;
          sort_order?: number;
          supplier_cost_cents?: number | null;
          supplier_sku?: string | null;
          supplier_slug?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      proxy_purposes: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          description: string;
          label: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          description?: string;
          label: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          description?: string;
          label?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      proxy_subscription_events: {
        Row: {
          actor_user_id: string | null;
          created_at: string;
          description: string;
          event_type: string;
          from_status: string | null;
          id: string;
          subscription_id: string;
          to_status: string | null;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          created_at?: string;
          description?: string;
          event_type: string;
          from_status?: string | null;
          id?: string;
          subscription_id: string;
          to_status?: string | null;
        };
        Update: {
          actor_user_id?: string | null;
          created_at?: string;
          description?: string;
          event_type?: string;
          from_status?: string | null;
          id?: string;
          subscription_id?: string;
          to_status?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "proxy_subscription_events_subscription_id_fkey";
            columns: ["subscription_id"];
            isOneToOne: false;
            referencedRelation: "proxy_subscriptions";
            referencedColumns: ["id"];
          },
        ];
      };
      proxy_subscriptions: {
        Row: {
          auto_renew: boolean;
          auto_renew_accepted_at: string | null;
          auto_renew_terms_version: string | null;
          cancel_reason: string | null;
          coupon_code: string | null;
          created_at: string;
          customer_note: string;
          cycle_days: number;
          cycle_end: string | null;
          cycle_start: string | null;
          devices: number;
          discount_cents: number;
          environment: string;
          external_id: string | null;
          id: string;
          idempotency_key: string;
          is_qa: boolean;
          last_sync_at: string | null;
          location: string;
          number: number;
          operational_quantity: number;
          owner_id: string;
          payment_method: string | null;
          plan_id: string | null;
          plan_snapshot: NonNullable<Json>;
          protocol: string;
          purpose_code: string;
          quantity: number;
          status: string;
          subtotal_cents: number | null;
          sync_error: string | null;
          total_cents: number;
          unit_price_cents: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          auto_renew?: boolean;
          auto_renew_accepted_at?: string | null;
          auto_renew_terms_version?: string | null;
          cancel_reason?: string | null;
          coupon_code?: string | null;
          created_at?: string;
          customer_note?: string;
          cycle_days?: number;
          cycle_end?: string | null;
          cycle_start?: string | null;
          devices?: number;
          discount_cents?: number;
          environment?: string;
          external_id?: string | null;
          id?: string;
          idempotency_key: string;
          is_qa?: boolean;
          last_sync_at?: string | null;
          location: string;
          number?: number;
          operational_quantity?: number;
          owner_id: string;
          payment_method?: string | null;
          plan_id?: string | null;
          plan_snapshot?: NonNullable<Json>;
          protocol: string;
          purpose_code: string;
          quantity: number;
          status?: string;
          subtotal_cents?: number | null;
          sync_error?: string | null;
          total_cents: number;
          unit_price_cents: number;
          updated_at?: string;
        };
        Update: {
          auto_renew?: boolean;
          auto_renew_accepted_at?: string | null;
          auto_renew_terms_version?: string | null;
          cancel_reason?: string | null;
          coupon_code?: string | null;
          created_at?: string;
          customer_note?: string;
          cycle_days?: number;
          cycle_end?: string | null;
          cycle_start?: string | null;
          devices?: number;
          discount_cents?: number;
          environment?: string;
          external_id?: string | null;
          id?: string;
          idempotency_key?: string;
          is_qa?: boolean;
          last_sync_at?: string | null;
          location?: string;
          number?: number;
          operational_quantity?: number;
          owner_id?: string;
          payment_method?: string | null;
          plan_id?: string | null;
          plan_snapshot?: NonNullable<Json>;
          protocol?: string;
          purpose_code?: string;
          quantity?: number;
          status?: string;
          subtotal_cents?: number | null;
          sync_error?: string | null;
          total_cents?: number;
          unit_price_cents?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proxy_subscriptions_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "proxy_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      proxy_supplier_backoff: {
        Row: {
          blocked_until: string;
          provider: string;
        };
        ComputedFields: never;
        Insert: {
          blocked_until: string;
          provider: string;
        };
        Update: {
          blocked_until?: string;
          provider?: string;
        };
        Relationships: [];
      };
      proxy_supplier_cache: {
        Row: {
          body: NonNullable<Json>;
          cache_key: string;
          expires_at: string;
          fetched_at: string;
          provider: string;
        };
        ComputedFields: never;
        Insert: {
          body?: NonNullable<Json>;
          cache_key: string;
          expires_at: string;
          fetched_at?: string;
          provider: string;
        };
        Update: {
          body?: NonNullable<Json>;
          cache_key?: string;
          expires_at?: string;
          fetched_at?: string;
          provider?: string;
        };
        Relationships: [];
      };
      proxy_supplier_catalog: {
        Row: {
          available: boolean;
          content_hash: string;
          cost_cents: number | null;
          created_at: string;
          detail: Json | null;
          detail_fetched_at: string | null;
          fetched_at: string;
          kind: string;
          provider: string;
          raw: NonNullable<Json>;
          removed_at: string | null;
          slug: string;
          supplier_name: string;
          supplier_options: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          available?: boolean;
          content_hash?: string;
          cost_cents?: number | null;
          created_at?: string;
          detail?: Json | null;
          detail_fetched_at?: string | null;
          fetched_at?: string;
          kind?: string;
          provider?: string;
          raw?: NonNullable<Json>;
          removed_at?: string | null;
          slug: string;
          supplier_name?: string;
          supplier_options?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          available?: boolean;
          content_hash?: string;
          cost_cents?: number | null;
          created_at?: string;
          detail?: Json | null;
          detail_fetched_at?: string | null;
          fetched_at?: string;
          kind?: string;
          provider?: string;
          raw?: NonNullable<Json>;
          removed_at?: string | null;
          slug?: string;
          supplier_name?: string;
          supplier_options?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [];
      };
      proxy_supplier_rate_limit: {
        Row: {
          calls: number;
          provider: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          calls?: number;
          provider: string;
          window_start: string;
        };
        Update: {
          calls?: number;
          provider?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      referrals: {
        Row: {
          code: string;
          created_at: string;
          environment: string;
          id: string;
          qualified_at: string | null;
          referred_user_id: string | null;
          referrer_user_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          environment?: string;
          id?: string;
          qualified_at?: string | null;
          referred_user_id?: string | null;
          referrer_user_id: string;
          status?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          environment?: string;
          id?: string;
          qualified_at?: string | null;
          referred_user_id?: string | null;
          referrer_user_id?: string;
          status?: string;
        };
        Relationships: [];
      };
      role_permissions: {
        Row: {
          created_at: string;
          id: string;
          permission: string;
          role: Database["public"]["Enums"]["app_role"];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          permission: string;
          role: Database["public"]["Enums"]["app_role"];
        };
        Update: {
          created_at?: string;
          id?: string;
          permission?: string;
          role?: Database["public"]["Enums"]["app_role"];
        };
        Relationships: [];
      };
      section_visibility: {
        Row: {
          description: string | null;
          group_name: string;
          key: string;
          label: string;
          route: string | null;
          sort_order: number;
          updated_at: string;
          updated_by: string | null;
          visible: boolean;
        };
        ComputedFields: never;
        Insert: {
          description?: string | null;
          group_name: string;
          key: string;
          label: string;
          route?: string | null;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
          visible?: boolean;
        };
        Update: {
          description?: string | null;
          group_name?: string;
          key?: string;
          label?: string;
          route?: string | null;
          sort_order?: number;
          updated_at?: string;
          updated_by?: string | null;
          visible?: boolean;
        };
        Relationships: [];
      };
      security_activities: {
        Row: {
          approximate_location: string | null;
          created_at: string;
          event_type: string;
          id: string;
          ip: unknown;
          masked_ip: string | null;
          metadata: NonNullable<Json>;
          status: string;
          summary: string;
          user_agent: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          approximate_location?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          ip?: unknown;
          masked_ip?: string | null;
          metadata?: NonNullable<Json>;
          status?: string;
          summary: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          approximate_location?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          ip?: unknown;
          masked_ip?: string | null;
          metadata?: NonNullable<Json>;
          status?: string;
          summary?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      security_alerts: {
        Row: {
          created_at: string;
          details: NonNullable<Json>;
          id: string;
          kind: string;
          resolution_note: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          severity: string;
          status: string;
          title: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details?: NonNullable<Json>;
          id?: string;
          kind: string;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          severity: string;
          status?: string;
          title: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          details?: NonNullable<Json>;
          id?: string;
          kind?: string;
          resolution_note?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
          severity?: string;
          status?: string;
          title?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      security_events: {
        Row: {
          created_at: string;
          description: string | null;
          id: string;
          ip: unknown;
          ip_hash: string | null;
          kind: string;
          metadata: NonNullable<Json>;
          severity: string;
          user_agent: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          id?: string;
          ip?: unknown;
          ip_hash?: string | null;
          kind: string;
          metadata?: NonNullable<Json>;
          severity?: string;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          id?: string;
          ip?: unknown;
          ip_hash?: string | null;
          kind?: string;
          metadata?: NonNullable<Json>;
          severity?: string;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      sheet_stock_rows: {
        Row: {
          created_at: string;
          inventory_item_id: string;
          marked_sold_at: string | null;
          row_number: number;
          sheet_id: number;
          sheet_title: string;
          spreadsheet_id: string;
          status_column: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          inventory_item_id: string;
          marked_sold_at?: string | null;
          row_number: number;
          sheet_id?: number;
          sheet_title: string;
          spreadsheet_id: string;
          status_column?: string;
        };
        Update: {
          created_at?: string;
          inventory_item_id?: string;
          marked_sold_at?: string | null;
          row_number?: number;
          sheet_id?: number;
          sheet_title?: string;
          spreadsheet_id?: string;
          status_column?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sheet_stock_rows_inventory_item_id_fkey";
            columns: ["inventory_item_id"];
            isOneToOne: true;
            referencedRelation: "inventory_items";
            referencedColumns: ["id"];
          },
        ];
      };
      site_settings: {
        Row: {
          group_name: string;
          is_public: boolean;
          key: string;
          label: string;
          updated_at: string;
          updated_by: string | null;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          group_name?: string;
          is_public?: boolean;
          key: string;
          label: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
        };
        Update: {
          group_name?: string;
          is_public?: boolean;
          key?: string;
          label?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      sms_activation_finance: {
        Row: {
          activation_id: string;
          cost_cents: number | null;
          cost_usd: number | null;
          ledger_id: string | null;
          margin_cents: number | null;
          provider_refund_confirmed: boolean;
          refund_ledger_id: string | null;
          usd_brl: number | null;
        };
        ComputedFields: never;
        Insert: {
          activation_id: string;
          cost_cents?: number | null;
          cost_usd?: number | null;
          ledger_id?: string | null;
          margin_cents?: number | null;
          provider_refund_confirmed?: boolean;
          refund_ledger_id?: string | null;
          usd_brl?: number | null;
        };
        Update: {
          activation_id?: string;
          cost_cents?: number | null;
          cost_usd?: number | null;
          ledger_id?: string | null;
          margin_cents?: number | null;
          provider_refund_confirmed?: boolean;
          refund_ledger_id?: string | null;
          usd_brl?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "sms_activation_finance_activation_id_fkey";
            columns: ["activation_id"];
            isOneToOne: true;
            referencedRelation: "sms_activations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sms_activation_finance_ledger_id_fkey";
            columns: ["ledger_id"];
            isOneToOne: false;
            referencedRelation: "wallet_ledger";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sms_activation_finance_refund_ledger_id_fkey";
            columns: ["refund_ledger_id"];
            isOneToOne: false;
            referencedRelation: "wallet_ledger";
            referencedColumns: ["id"];
          },
        ];
      };
      sms_activations: {
        Row: {
          created_at: string;
          environment: string;
          expires_at: string | null;
          id: string;
          idempotency_key: string;
          last_checked_at: string | null;
          phone: string | null;
          price_cents: number;
          provider_activation_id: string | null;
          received_at: string | null;
          service_code: string;
          service_name: string;
          sms_code: string | null;
          status: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          environment?: string;
          expires_at?: string | null;
          id?: string;
          idempotency_key: string;
          last_checked_at?: string | null;
          phone?: string | null;
          price_cents?: number;
          provider_activation_id?: string | null;
          received_at?: string | null;
          service_code: string;
          service_name: string;
          sms_code?: string | null;
          status?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          environment?: string;
          expires_at?: string | null;
          id?: string;
          idempotency_key?: string;
          last_checked_at?: string | null;
          phone?: string | null;
          price_cents?: number;
          provider_activation_id?: string | null;
          received_at?: string | null;
          service_code?: string;
          service_name?: string;
          sms_code?: string | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sms_activations_service_code_fkey";
            columns: ["service_code"];
            isOneToOne: false;
            referencedRelation: "sms_services";
            referencedColumns: ["code"];
          },
        ];
      };
      sms_events: {
        Row: {
          activation_id: string | null;
          actor_id: string | null;
          created_at: string;
          description: string;
          id: string;
          kind: string;
        };
        ComputedFields: never;
        Insert: {
          activation_id?: string | null;
          actor_id?: string | null;
          created_at?: string;
          description: string;
          id?: string;
          kind: string;
        };
        Update: {
          activation_id?: string | null;
          actor_id?: string | null;
          created_at?: string;
          description?: string;
          id?: string;
          kind?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sms_events_activation_id_fkey";
            columns: ["activation_id"];
            isOneToOne: false;
            referencedRelation: "sms_activations";
            referencedColumns: ["id"];
          },
        ];
      };
      sms_favorites: {
        Row: {
          created_at: string;
          service_code: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          service_code: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          service_code?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sms_favorites_service_code_fkey";
            columns: ["service_code"];
            isOneToOne: false;
            referencedRelation: "sms_services";
            referencedColumns: ["code"];
          },
        ];
      };
      sms_rate_limits: {
        Row: {
          hits: number;
          scope: string;
          window_start: string;
        };
        ComputedFields: never;
        Insert: {
          hits?: number;
          scope: string;
          window_start?: string;
        };
        Update: {
          hits?: number;
          scope?: string;
          window_start?: string;
        };
        Relationships: [];
      };
      sms_service_costs: {
        Row: {
          cost_cents: number;
          cost_usd: number;
          margin_cents: number;
          service_code: string;
          updated_at: string;
          usd_brl: number;
        };
        ComputedFields: never;
        Insert: {
          cost_cents: number;
          cost_usd: number;
          margin_cents: number;
          service_code: string;
          updated_at?: string;
          usd_brl: number;
        };
        Update: {
          cost_cents?: number;
          cost_usd?: number;
          margin_cents?: number;
          service_code?: string;
          updated_at?: string;
          usd_brl?: number;
        };
        Relationships: [
          {
            foreignKeyName: "sms_service_costs_service_code_fkey";
            columns: ["service_code"];
            isOneToOne: true;
            referencedRelation: "sms_services";
            referencedColumns: ["code"];
          },
        ];
      };
      sms_services: {
        Row: {
          allowed: boolean;
          available: number;
          code: string;
          country_code: string;
          name: string;
          popular: boolean;
          price_cents: number;
          updated_at: string;
          verified: boolean;
        };
        ComputedFields: never;
        Insert: {
          allowed?: boolean;
          available?: number;
          code: string;
          country_code?: string;
          name: string;
          popular?: boolean;
          price_cents?: number;
          updated_at?: string;
          verified?: boolean;
        };
        Update: {
          allowed?: boolean;
          available?: number;
          code?: string;
          country_code?: string;
          name?: string;
          popular?: boolean;
          price_cents?: number;
          updated_at?: string;
          verified?: boolean;
        };
        Relationships: [];
      };
      sms_settings: {
        Row: {
          allowed_services: string[];
          catalog_verified: boolean;
          country_verified: boolean;
          id: boolean;
          max_cost_usd: number | null;
          minimum_margin_cents: number;
          updated_at: string;
          updated_by: string | null;
          usd_brl: number | null;
        };
        ComputedFields: never;
        Insert: {
          allowed_services?: string[];
          catalog_verified?: boolean;
          country_verified?: boolean;
          id?: boolean;
          max_cost_usd?: number | null;
          minimum_margin_cents?: number;
          updated_at?: string;
          updated_by?: string | null;
          usd_brl?: number | null;
        };
        Update: {
          allowed_services?: string[];
          catalog_verified?: boolean;
          country_verified?: boolean;
          id?: boolean;
          max_cost_usd?: number | null;
          minimum_margin_cents?: number;
          updated_at?: string;
          updated_by?: string | null;
          usd_brl?: number | null;
        };
        Relationships: [];
      };
      supplier_applications: {
        Row: {
          cnpj: string;
          created_at: string;
          id: string;
          legal_name: string;
          review_note: string | null;
          reviewed_at: string | null;
          status: string;
          submitted_at: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          cnpj: string;
          created_at?: string;
          id?: string;
          legal_name: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          status?: string;
          submitted_at?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          cnpj?: string;
          created_at?: string;
          id?: string;
          legal_name?: string;
          review_note?: string | null;
          reviewed_at?: string | null;
          status?: string;
          submitted_at?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      supplier_profiles: {
        Row: {
          active: boolean;
          admin_note: string | null;
          created_at: string;
          discount_basis_points: number;
          updated_at: string;
          updated_by: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          admin_note?: string | null;
          created_at?: string;
          discount_basis_points?: number;
          updated_at?: string;
          updated_by?: string | null;
          user_id: string;
        };
        Update: {
          active?: boolean;
          admin_note?: string | null;
          created_at?: string;
          discount_basis_points?: number;
          updated_at?: string;
          updated_by?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      suppliers: {
        Row: {
          cnpj: string | null;
          contact_name: string | null;
          contact_phone: string | null;
          created_at: string;
          id: string;
          legal_name: string;
          notes: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cnpj?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          id?: string;
          legal_name: string;
          notes?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          cnpj?: string | null;
          contact_name?: string | null;
          contact_phone?: string | null;
          created_at?: string;
          id?: string;
          legal_name?: string;
          notes?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      support_messages: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          sender_kind: string;
          sender_user_id: string | null;
          ticket_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          id?: string;
          sender_kind: string;
          sender_user_id?: string | null;
          ticket_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          sender_kind?: string;
          sender_user_id?: string | null;
          ticket_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_messages_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_quick_replies: {
        Row: {
          active: boolean;
          body: string;
          created_at: string;
          id: string;
          sort_order: number;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          body: string;
          created_at?: string;
          id?: string;
          sort_order?: number;
          title: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          body?: string;
          created_at?: string;
          id?: string;
          sort_order?: number;
          title?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      support_ticket_reads: {
        Row: {
          last_read_at: string;
          ticket_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          last_read_at?: string;
          ticket_id: string;
          user_id: string;
        };
        Update: {
          last_read_at?: string;
          ticket_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "support_ticket_reads_ticket_id_fkey";
            columns: ["ticket_id"];
            isOneToOne: false;
            referencedRelation: "support_tickets";
            referencedColumns: ["id"];
          },
        ];
      };
      support_tickets: {
        Row: {
          assigned_to: string | null;
          category: string;
          closed_at: string | null;
          created_at: string;
          id: string;
          last_reply_at: string | null;
          order_id: string | null;
          priority: string;
          status: string;
          subject: string;
          ticket_number: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          assigned_to?: string | null;
          category?: string;
          closed_at?: string | null;
          created_at?: string;
          id?: string;
          last_reply_at?: string | null;
          order_id?: string | null;
          priority?: string;
          status?: string;
          subject: string;
          ticket_number?: never;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          assigned_to?: string | null;
          category?: string;
          closed_at?: string | null;
          created_at?: string;
          id?: string;
          last_reply_at?: string | null;
          order_id?: string | null;
          priority?: string;
          status?: string;
          subject?: string;
          ticket_number?: never;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      temp_email_mail_tm_gate: {
        Row: {
          blocked_until: string;
          id: boolean;
          permits: string[];
        };
        ComputedFields: never;
        Insert: {
          blocked_until?: string;
          id?: boolean;
          permits?: string[];
        };
        Update: {
          blocked_until?: string;
          id?: boolean;
          permits?: string[];
        };
        Relationships: [];
      };
      temp_email_mailboxes: {
        Row: {
          ciphertext: string | null;
          created_at: string;
          expires_at: string;
          iv: string | null;
          key_version: number;
          lease_id: string | null;
          lease_until: string | null;
          owner_id: string;
          purge_after: string;
          session_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          ciphertext?: string | null;
          created_at?: string;
          expires_at?: string;
          iv?: string | null;
          key_version?: number;
          lease_id?: string | null;
          lease_until?: string | null;
          owner_id: string;
          purge_after?: string;
          session_id?: string;
          status?: string;
        };
        Update: {
          ciphertext?: string | null;
          created_at?: string;
          expires_at?: string;
          iv?: string | null;
          key_version?: number;
          lease_id?: string | null;
          lease_until?: string | null;
          owner_id?: string;
          purge_after?: string;
          session_id?: string;
          status?: string;
        };
        Relationships: [];
      };
      tier_benefits: {
        Row: {
          active: boolean;
          created_at: string;
          description: string;
          discount_basis_points: number;
          eligibility_group: string | null;
          id: string;
          name: string;
          reward_name: string | null;
          sort_order: number;
          tier_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          description?: string;
          discount_basis_points?: number;
          eligibility_group?: string | null;
          id?: string;
          name: string;
          reward_name?: string | null;
          sort_order?: number;
          tier_id: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          description?: string;
          discount_basis_points?: number;
          eligibility_group?: string | null;
          id?: string;
          name?: string;
          reward_name?: string | null;
          sort_order?: number;
          tier_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tier_benefits_tier_id_fkey";
            columns: ["tier_id"];
            isOneToOne: false;
            referencedRelation: "benefit_tiers";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      wallet_bonus_campaigns: {
        Row: {
          active: boolean;
          bonus_basis_points: number;
          created_at: string;
          description: string;
          fixed_bonus_cents: number;
          id: string;
          maximum_bonus_cents: number | null;
          minimum_deposit_cents: number;
          name: string;
          terms: string;
          updated_at: string;
          valid_from: string | null;
          valid_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          bonus_basis_points?: number;
          created_at?: string;
          description?: string;
          fixed_bonus_cents?: number;
          id?: string;
          maximum_bonus_cents?: number | null;
          minimum_deposit_cents?: number;
          name: string;
          terms?: string;
          updated_at?: string;
          valid_from?: string | null;
          valid_until?: string | null;
        };
        Update: {
          active?: boolean;
          bonus_basis_points?: number;
          created_at?: string;
          description?: string;
          fixed_bonus_cents?: number;
          id?: string;
          maximum_bonus_cents?: number | null;
          minimum_deposit_cents?: number;
          name?: string;
          terms?: string;
          updated_at?: string;
          valid_from?: string | null;
          valid_until?: string | null;
        };
        Relationships: [];
      };
      wallet_credit_requests: {
        Row: {
          actor_id: string;
          amount_cents: number;
          auth_attempts: number;
          auth_binding: string | null;
          auth_code_hash: string | null;
          auth_expires_at: string | null;
          auth_used_at: string | null;
          code_channel: string | null;
          code_destination_hash: string | null;
          code_sends: number;
          created_at: string;
          environment: string;
          id: string;
          last_code_sent_at: string | null;
          ledger_entry_id: string | null;
          payment_reference: string | null;
          payment_verified_at: string | null;
          payment_verified_note: string | null;
          reason: string;
          receipt_path: string;
          receipt_sha256: string;
          status: string;
          target_user_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id: string;
          amount_cents: number;
          auth_attempts?: number;
          auth_binding?: string | null;
          auth_code_hash?: string | null;
          auth_expires_at?: string | null;
          auth_used_at?: string | null;
          code_channel?: string | null;
          code_destination_hash?: string | null;
          code_sends?: number;
          created_at?: string;
          environment?: string;
          id?: string;
          last_code_sent_at?: string | null;
          ledger_entry_id?: string | null;
          payment_reference?: string | null;
          payment_verified_at?: string | null;
          payment_verified_note?: string | null;
          reason: string;
          receipt_path: string;
          receipt_sha256: string;
          status?: string;
          target_user_id: string;
          updated_at?: string;
        };
        Update: {
          actor_id?: string;
          amount_cents?: number;
          auth_attempts?: number;
          auth_binding?: string | null;
          auth_code_hash?: string | null;
          auth_expires_at?: string | null;
          auth_used_at?: string | null;
          code_channel?: string | null;
          code_destination_hash?: string | null;
          code_sends?: number;
          created_at?: string;
          environment?: string;
          id?: string;
          last_code_sent_at?: string | null;
          ledger_entry_id?: string | null;
          payment_reference?: string | null;
          payment_verified_at?: string | null;
          payment_verified_note?: string | null;
          reason?: string;
          receipt_path?: string;
          receipt_sha256?: string;
          status?: string;
          target_user_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      wallet_ledger: {
        Row: {
          actor_admin_id: string | null;
          adjustment_reason: string | null;
          created_at: string;
          description: string;
          entry_type: string;
          environment: string;
          id: string;
          idempotency_key: string;
          metadata: NonNullable<Json>;
          promo_amount_cents: number;
          promo_balance_after_cents: number;
          promotional_expires_at: string | null;
          real_amount_cents: number;
          real_balance_after_cents: number;
          reference_id: string | null;
          reference_type: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_admin_id?: string | null;
          adjustment_reason?: string | null;
          created_at?: string;
          description: string;
          entry_type: string;
          environment?: string;
          id?: string;
          idempotency_key: string;
          metadata?: NonNullable<Json>;
          promo_amount_cents?: number;
          promo_balance_after_cents: number;
          promotional_expires_at?: string | null;
          real_amount_cents?: number;
          real_balance_after_cents: number;
          reference_id?: string | null;
          reference_type?: string | null;
          user_id: string;
        };
        Update: {
          actor_admin_id?: string | null;
          adjustment_reason?: string | null;
          created_at?: string;
          description?: string;
          entry_type?: string;
          environment?: string;
          id?: string;
          idempotency_key?: string;
          metadata?: NonNullable<Json>;
          promo_amount_cents?: number;
          promo_balance_after_cents?: number;
          promotional_expires_at?: string | null;
          real_amount_cents?: number;
          real_balance_after_cents?: number;
          reference_id?: string | null;
          reference_type?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      wallet_topup_unlocks: {
        Row: {
          created_at: string;
          reason: string | null;
          unlocked_by: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          reason?: string | null;
          unlocked_by: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          reason?: string | null;
          unlocked_by?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      wallet_topups: {
        Row: {
          amount_cents: number;
          confirmed_at: string | null;
          created_at: string;
          environment: string;
          failure_reason: string | null;
          first_approved_at: string | null;
          first_approver: string | null;
          id: string;
          idempotency_key: string;
          provider: string;
          provider_confirmed_at: string | null;
          provider_payment_id: string | null;
          received_cents: number | null;
          review_note: string | null;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          confirmed_at?: string | null;
          created_at?: string;
          environment?: string;
          failure_reason?: string | null;
          first_approved_at?: string | null;
          first_approver?: string | null;
          id?: string;
          idempotency_key: string;
          provider?: string;
          provider_confirmed_at?: string | null;
          provider_payment_id?: string | null;
          received_cents?: number | null;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          amount_cents?: number;
          confirmed_at?: string | null;
          created_at?: string;
          environment?: string;
          failure_reason?: string | null;
          first_approved_at?: string | null;
          first_approver?: string | null;
          id?: string;
          idempotency_key?: string;
          provider?: string;
          provider_confirmed_at?: string | null;
          provider_payment_id?: string | null;
          received_cents?: number | null;
          review_note?: string | null;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      admin_account_security_service: {
        Args: { p_user: string };
        Returns: Json;
      };
      admin_adjust_wallet_service: {
        Args: {
          _actor: string;
          _environment?: string;
          _idempotency_key: string;
          _promo_delta: number;
          _real_delta: number;
          _reason: string;
          _target: string;
        };
        Returns: string;
      };
      approve_wallet_topup_service: {
        Args: { _actor: string; _note: string; _topup_id: string };
        Returns: string;
      };
      asaas_cancel_preparation_service: {
        Args: { p_actor: string; p_order: string };
        Returns: string;
      };
      asaas_hold_payment_review_service: {
        Args: { p_order_id: string; p_reference: string };
        Returns: string;
      };
      asaas_prd_dispatch: { Args: Record<PropertyKey, never>; Returns: number };
      asaas_prd_expiry_disarm_if_drained: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      asaas_prd_recovery_candidates: {
        Args: { p_limit?: number };
        Returns: {
          amount_cents: number;
          created_at: string;
          environment: string;
          external_reference: string | null;
          failure_reason: string | null;
          id: string;
          method: string;
          order_id: string;
          status: string;
          updated_at: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "payment_attempts";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      asaas_prepare_controlled_service: {
        Args: {
          p_actor: string;
          p_amount: number;
          p_authorization: string;
          p_buyer: string;
          p_key: string;
          p_product: number;
          p_quantity: number;
        };
        Returns: string;
      };
      asaas_retry_digital_delivery_service: {
        Args: { p_order_id: string; p_reference: string };
        Returns: string;
      };
      asaas_sandbox_confirm: {
        Args: {
          p_payment_id: string;
          p_provider_status: string;
          p_received_cents: number;
        };
        Returns: boolean;
      };
      asaas_sbx_expiry_disarm_if_drained: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      confirm_wallet_topup_service: {
        Args: {
          _provider_status: string;
          _received_cents: number;
          _topup_id: string;
        };
        Returns: boolean;
      };
      create_sandbox_order_service: {
        Args: {
          _actor: string;
          _idempotency_key: string;
          _product_id: number;
          _quantity: number;
          _target: string;
        };
        Returns: string;
      };
      deliver_inventory_item_service: {
        Args: { p_environment?: string; p_order_item_id: string };
        Returns: string;
      };
      digital_delivery_complete: {
        Args: { p: Json; q: number };
        Returns: boolean;
      };
      digital_delivery_value: { Args: { p: Json }; Returns: string };
      expire_inventory_reservations_service: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      finance_summary_service: { Args: { p_since: string }; Returns: Json };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      import_inventory_batch_service: {
        Args: {
          p_actor: string;
          p_environment: string;
          p_ip?: string;
          p_label: string;
          p_product: number;
          p_skipped?: number;
          p_source: string;
          p_units: Json;
        };
        Returns: Json;
      };
      inventory_unit_created_on: { Args: { p: Json }; Returns: string };
      is_super_admin: { Args: { _user_id: string }; Returns: boolean };
      is_valid_cnpj: { Args: { p: string }; Returns: boolean };
      pix_cancel_order_service: {
        Args: { _order_id: string; _reason: string; _reference: string };
        Returns: string;
      };
      pix_confirm_order_service: {
        Args: {
          _order_id: string;
          _provider_status: string;
          _received_cents: number;
          _reference: string;
        };
        Returns: string;
      };
      pix_create_test_order_service: {
        Args: {
          _actor: string;
          _idempotency_key: string;
          _product_id: number;
          _provider: string;
          _target: string;
        };
        Returns: string;
      };
      product_review_eligible: {
        Args: { _order: string; _product: number; _user: string };
        Returns: boolean;
      };
      proxy_customer_pay_wallet_service: {
        Args: { p_subscription: string; p_user: string };
        Returns: string;
      };
      proxy_delivery_commit: {
        Args: {
          p_credentials: Json;
          p_expires_at?: string;
          p_reason: string;
          p_starts_at?: string;
          p_subscription: string;
          p_supplier_uuid: string;
        };
        Returns: boolean;
      };
      proxy_delivery_remember: {
        Args: { p_subscription: string; p_supplier_uuid: string };
        Returns: boolean;
      };
      proxy_fulfillment_claim: { Args: { p_id: string }; Returns: boolean };
      proxy_fulfillment_open: {
        Args: { p_actor: string; p_subscription: string };
        Returns: string;
      };
      proxy_fulfillment_pay_wallet: {
        Args: { p_actor: string; p_id: string };
        Returns: string;
      };
      proxy_lifecycle_sync: {
        Args: {
          p_expires_at?: string;
          p_starts_at?: string;
          p_status: string;
          p_subscription: string;
          p_supplier_uuid: string;
        };
        Returns: string;
      };
      proxy_pix_cancel_service: {
        Args: { p_reason: string; p_reference: string; p_subscription: string };
        Returns: string;
      };
      proxy_pix_confirm_service: {
        Args: {
          p_received_cents: number;
          p_reference: string;
          p_subscription: string;
        };
        Returns: string;
      };
      proxy_supplier_set_backoff: {
        Args: { p_provider: string; p_seconds: number };
        Returns: undefined;
      };
      proxy_supplier_take_slot: {
        Args: { p_limit: number; p_provider: string };
        Returns: number;
      };
      purge_analytics_events: {
        Args: { retention_days?: number };
        Returns: number;
      };
      purge_old_ips: { Args: { retention_days?: number }; Returns: undefined };
      qa_customer_test_order_service: {
        Args: { _idempotency_key: string; _product_id: number; _user: string };
        Returns: string;
      };
      reject_wallet_topup_service: {
        Args: { _actor: string; _note: string; _topup_id: string };
        Returns: undefined;
      };
      reserve_inventory_items_service: {
        Args: {
          p_minutes?: number;
          p_order_id: string;
          p_product_id: number;
          p_quantity: number;
        };
        Returns: number;
      };
      run_wallet_attack_suite_service: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      sicoob_retry_digital_delivery_service: {
        Args: { p_order_id: string; p_reference: string };
        Returns: string;
      };
      sms_take_rate_slot: {
        Args: { p_limit: number; p_scope: string; p_seconds: number };
        Returns: boolean;
      };
      storefront_catalog: { Args: Record<PropertyKey, never>; Returns: Json };
      support_mark_read_service: {
        Args: { p_ticket: string; p_until: string; p_user: string };
        Returns: undefined;
      };
      support_unread_service: {
        Args: { p_user: string };
        Returns: {
          kind: string;
          ticket_id: string;
        }[];
      };
      temp_email_mail_tm_backoff: {
        Args: { p_seconds: number };
        Returns: undefined;
      };
      temp_email_mail_tm_take_permit: {
        Args: Record<PropertyKey, never>;
        Returns: {
          allowed: boolean;
          retry_after_ms: number;
        }[];
      };
      temp_email_mailbox_claim: {
        Args: { p_lease: string; p_owner: string };
        Returns: boolean;
      };
      temp_email_mailbox_purge: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      temp_email_mailbox_release: {
        Args: { p_lease: string; p_owner: string };
        Returns: undefined;
      };
      wallet_credit_cancel_service: {
        Args: { p_actor: string; p_request: string };
        Returns: undefined;
      };
      wallet_credit_execute_service: {
        Args: { p_actor: string; p_code_hash: string; p_request: string };
        Returns: string;
      };
      wallet_credit_issue_code_service: {
        Args: {
          p_actor: string;
          p_channel: string;
          p_code_hash: string;
          p_destination_hash: string;
          p_request: string;
          p_ttl_seconds: number;
        };
        Returns: undefined;
      };
      wallet_credit_verify_payment_service: {
        Args: { p_actor: string; p_note: string; p_request: string };
        Returns: undefined;
      };
      wallet_pay_order_service: {
        Args: { p_order: string; p_user: string };
        Returns: string;
      };
      wallet_reconcile_service: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      wallet_topup_eligible_service: {
        Args: { _user: string };
        Returns: boolean;
      };
    };
    Enums: {
      app_role:
        | "super_admin"
        | "admin"
        | "catalog_manager"
        | "order_manager"
        | "support_agent"
        | "finance_manager"
        | "content_manager"
        | "security_manager";
      bm_sale_mode: "ready_delivery" | "whatsapp_only";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "super_admin",
        "admin",
        "catalog_manager",
        "order_manager",
        "support_agent",
        "finance_manager",
        "content_manager",
        "security_manager",
      ],
      bm_sale_mode: ["ready_delivery", "whatsapp_only"],
    },
  },
} as const;
