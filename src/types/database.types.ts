export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '17.1';
  };
  public: {
    Tables: {
      categories: {
        Row: {
          created_at: string;
          household_id: string;
          icon: string | null;
          id: string;
          is_archived: boolean;
          name: string;
          role: Database['public']['Enums']['category_role'];
          slug: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          household_id: string;
          icon?: string | null;
          id?: string;
          is_archived?: boolean;
          name: string;
          role: Database['public']['Enums']['category_role'];
          slug: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          household_id?: string;
          icon?: string | null;
          id?: string;
          is_archived?: boolean;
          name?: string;
          role?: Database['public']['Enums']['category_role'];
          slug?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'categories_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      cook_access_links: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          failed_pin_attempts: number;
          has_pin: boolean | null;
          household_id: string;
          id: string;
          label: string;
          last_used_at: string | null;
          locked_until: string | null;
          pin_hash: string | null;
          revoked_at: string | null;
          show_prep_notes: boolean;
          token_hash: string;
          upcoming_days: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          failed_pin_attempts?: number;
          has_pin?: never;
          household_id: string;
          id?: string;
          label: string;
          last_used_at?: string | null;
          locked_until?: string | null;
          pin_hash?: string | null;
          revoked_at?: string | null;
          show_prep_notes?: boolean;
          token_hash: string;
          upcoming_days?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          failed_pin_attempts?: number;
          has_pin?: never;
          household_id?: string;
          id?: string;
          label?: string;
          last_used_at?: string | null;
          locked_until?: string | null;
          pin_hash?: string | null;
          revoked_at?: string | null;
          show_prep_notes?: boolean;
          token_hash?: string;
          upcoming_days?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cook_access_links_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cook_access_links_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      cook_link_sessions: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          last_seen_at: string;
          link_id: string;
          session_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          expires_at: string;
          id?: string;
          last_seen_at?: string;
          link_id: string;
          session_hash: string;
        };
        Update: {
          created_at?: string;
          expires_at?: string;
          id?: string;
          last_seen_at?: string;
          link_id?: string;
          session_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cook_link_sessions_link_id_fkey';
            columns: ['link_id'];
            isOneToOne: false;
            referencedRelation: 'cook_access_links';
            referencedColumns: ['id'];
          },
        ];
      };
      cooking_history: {
        Row: {
          cooked_date: string;
          household_id: string;
          id: string;
          meal_plan_id: string | null;
          notes: string | null;
          recorded_at: string;
          recorded_by: string | null;
          slot: Database['public']['Enums']['meal_slot'];
          status: Database['public']['Enums']['cooked_status'];
          stock_deducted_at: string | null;
          stock_deducted_by: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cooked_date: string;
          household_id: string;
          id?: string;
          meal_plan_id?: string | null;
          notes?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          slot: Database['public']['Enums']['meal_slot'];
          status: Database['public']['Enums']['cooked_status'];
          stock_deducted_at?: string | null;
          stock_deducted_by?: string | null;
          updated_at?: string;
        };
        Update: {
          cooked_date?: string;
          household_id?: string;
          id?: string;
          meal_plan_id?: string | null;
          notes?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          slot?: Database['public']['Enums']['meal_slot'];
          status?: Database['public']['Enums']['cooked_status'];
          stock_deducted_at?: string | null;
          stock_deducted_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cooking_history_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cooking_history_meal_plan_id_fkey';
            columns: ['meal_plan_id'];
            isOneToOne: false;
            referencedRelation: 'meal_plans';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cooking_history_recorded_by_fkey';
            columns: ['recorded_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cooking_history_stock_deducted_by_fkey';
            columns: ['stock_deducted_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      cooking_history_items: {
        Row: {
          category_id_snapshot: string | null;
          category_name_snapshot: string | null;
          custom_name: string | null;
          dish_id: string | null;
          dish_name_snapshot: string;
          history_id: string;
          household_id: string;
          id: string;
          position: number;
          role: Database['public']['Enums']['item_role'];
        };
        ComputedFields: never;
        Insert: {
          category_id_snapshot?: string | null;
          category_name_snapshot?: string | null;
          custom_name?: string | null;
          dish_id?: string | null;
          dish_name_snapshot: string;
          history_id: string;
          household_id: string;
          id?: string;
          position?: number;
          role: Database['public']['Enums']['item_role'];
        };
        Update: {
          category_id_snapshot?: string | null;
          category_name_snapshot?: string | null;
          custom_name?: string | null;
          dish_id?: string | null;
          dish_name_snapshot?: string;
          history_id?: string;
          household_id?: string;
          id?: string;
          position?: number;
          role?: Database['public']['Enums']['item_role'];
        };
        Relationships: [
          {
            foreignKeyName: 'cooking_history_items_household_id_dish_id_fkey';
            columns: ['household_id', 'dish_id'];
            isOneToOne: false;
            referencedRelation: 'dishes';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'cooking_history_items_household_id_history_id_fkey';
            columns: ['household_id', 'history_id'];
            isOneToOne: false;
            referencedRelation: 'cooking_history';
            referencedColumns: ['household_id', 'id'];
          },
        ];
      };
      dish_ingredient_requirements: {
        Row: {
          created_at: string;
          dish_id: string;
          household_id: string;
          id: string;
          inventory_item_id: string;
          notes: string | null;
          quantity: number | null;
          unit_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          dish_id: string;
          household_id: string;
          id?: string;
          inventory_item_id: string;
          notes?: string | null;
          quantity?: number | null;
          unit_id?: string | null;
        };
        Update: {
          created_at?: string;
          dish_id?: string;
          household_id?: string;
          id?: string;
          inventory_item_id?: string;
          notes?: string | null;
          quantity?: number | null;
          unit_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'dish_ingredient_requirements_household_id_dish_id_fkey';
            columns: ['household_id', 'dish_id'];
            isOneToOne: false;
            referencedRelation: 'dishes';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'dish_ingredient_requirements_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dish_ingredient_requirements_household_id_inventory_item_i_fkey';
            columns: ['household_id', 'inventory_item_id'];
            isOneToOne: false;
            referencedRelation: 'inventory_items';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'dish_ingredient_requirements_unit_id_fkey';
            columns: ['unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['id'];
          },
        ];
      };
      dish_tags: {
        Row: {
          created_at: string;
          dish_id: string;
          household_id: string;
          tag_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          dish_id: string;
          household_id: string;
          tag_id: string;
        };
        Update: {
          created_at?: string;
          dish_id?: string;
          household_id?: string;
          tag_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'dish_tags_household_id_dish_id_fkey';
            columns: ['household_id', 'dish_id'];
            isOneToOne: false;
            referencedRelation: 'dishes';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'dish_tags_household_id_tag_id_fkey';
            columns: ['household_id', 'tag_id'];
            isOneToOne: false;
            referencedRelation: 'tags';
            referencedColumns: ['household_id', 'id'];
          },
        ];
      };
      dishes: {
        Row: {
          archived_at: string | null;
          category_id: string;
          created_at: string;
          created_by: string | null;
          description: string | null;
          household_id: string;
          id: string;
          is_archived: boolean;
          name: string;
          prep_notes: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          category_id: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          household_id: string;
          id?: string;
          is_archived?: boolean;
          name: string;
          prep_notes?: string | null;
          updated_at?: string;
        };
        Update: {
          archived_at?: string | null;
          category_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string | null;
          household_id?: string;
          id?: string;
          is_archived?: boolean;
          name?: string;
          prep_notes?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'dishes_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'dishes_household_id_category_id_fkey';
            columns: ['household_id', 'category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'dishes_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      favourites: {
        Row: {
          created_at: string;
          dish_id: string;
          household_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          dish_id: string;
          household_id: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          dish_id?: string;
          household_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'favourites_household_id_dish_id_fkey';
            columns: ['household_id', 'dish_id'];
            isOneToOne: false;
            referencedRelation: 'dishes';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'favourites_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      holiday_coverage: {
        Row: {
          is_complete: boolean;
          is_verified: boolean;
          notes: string | null;
          region_code: string;
          source_id: string;
          type: Database['public']['Enums']['holiday_type'];
          updated_at: string;
          year: number;
        };
        ComputedFields: never;
        Insert: {
          is_complete: boolean;
          is_verified: boolean;
          notes?: string | null;
          region_code: string;
          source_id: string;
          type: Database['public']['Enums']['holiday_type'];
          updated_at?: string;
          year: number;
        };
        Update: {
          is_complete?: boolean;
          is_verified?: boolean;
          notes?: string | null;
          region_code?: string;
          source_id?: string;
          type?: Database['public']['Enums']['holiday_type'];
          updated_at?: string;
          year?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'holiday_coverage_source_id_fkey';
            columns: ['source_id'];
            isOneToOne: false;
            referencedRelation: 'holiday_sources';
            referencedColumns: ['id'];
          },
        ];
      };
      holiday_sources: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          is_official: boolean;
          issued_on: string | null;
          notes: string | null;
          publisher: string;
          reference: string | null;
          retrieved_on: string | null;
          title: string;
          updated_at: string;
          url: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          is_official: boolean;
          issued_on?: string | null;
          notes?: string | null;
          publisher: string;
          reference?: string | null;
          retrieved_on?: string | null;
          title: string;
          updated_at?: string;
          url?: string | null;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          is_official?: boolean;
          issued_on?: string | null;
          notes?: string | null;
          publisher?: string;
          reference?: string | null;
          retrieved_on?: string | null;
          title?: string;
          updated_at?: string;
          url?: string | null;
        };
        Relationships: [];
      };
      household_invites: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string;
          household_id: string;
          id: string;
          last_used_at: string | null;
          max_uses: number;
          revoked_at: string | null;
          role: Database['public']['Enums']['member_role'];
          token_hash: string;
          use_count: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at: string;
          household_id: string;
          id?: string;
          last_used_at?: string | null;
          max_uses?: number;
          revoked_at?: string | null;
          role?: Database['public']['Enums']['member_role'];
          token_hash: string;
          use_count?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          household_id?: string;
          id?: string;
          last_used_at?: string | null;
          max_uses?: number;
          revoked_at?: string | null;
          role?: Database['public']['Enums']['member_role'];
          token_hash?: string;
          use_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'household_invites_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'household_invites_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      household_members: {
        Row: {
          display_name: string | null;
          household_id: string;
          joined_at: string;
          role: Database['public']['Enums']['member_role'];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          display_name?: string | null;
          household_id: string;
          joined_at?: string;
          role?: Database['public']['Enums']['member_role'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          display_name?: string | null;
          household_id?: string;
          joined_at?: string;
          role?: Database['public']['Enums']['member_role'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'household_members_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'household_members_profile_fk';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      household_preferences: {
        Row: {
          confirmation_lookback_days: number;
          created_at: string;
          default_expiry_warning_days: number;
          default_lunch_accompaniment_ids: string[];
          holiday_regions: string[];
          holiday_types: Database['public']['Enums']['holiday_type'][];
          household_id: string;
          jain_convention_code: string;
          jain_pakshas: Database['public']['Enums']['paksha'][];
          members_can_edit_inventory: boolean;
          members_can_edit_stock: boolean;
          offer_stock_deduction_on_confirm: boolean;
          suggestion_avoid_same_lunch_category: boolean;
          suggestion_dinner_repeat_days: number;
          suggestion_limit_per_week: number;
          suggestion_limit_tag_id: string | null;
          suggestion_lunch_repeat_days: number;
          sunrise_convention: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          confirmation_lookback_days?: number;
          created_at?: string;
          default_expiry_warning_days?: number;
          default_lunch_accompaniment_ids?: string[];
          holiday_regions?: string[];
          holiday_types?: Database['public']['Enums']['holiday_type'][];
          household_id: string;
          jain_convention_code?: string;
          jain_pakshas?: Database['public']['Enums']['paksha'][];
          members_can_edit_inventory?: boolean;
          members_can_edit_stock?: boolean;
          offer_stock_deduction_on_confirm?: boolean;
          suggestion_avoid_same_lunch_category?: boolean;
          suggestion_dinner_repeat_days?: number;
          suggestion_limit_per_week?: number;
          suggestion_limit_tag_id?: string | null;
          suggestion_lunch_repeat_days?: number;
          sunrise_convention?: string;
          updated_at?: string;
        };
        Update: {
          confirmation_lookback_days?: number;
          created_at?: string;
          default_expiry_warning_days?: number;
          default_lunch_accompaniment_ids?: string[];
          holiday_regions?: string[];
          holiday_types?: Database['public']['Enums']['holiday_type'][];
          household_id?: string;
          jain_convention_code?: string;
          jain_pakshas?: Database['public']['Enums']['paksha'][];
          members_can_edit_inventory?: boolean;
          members_can_edit_stock?: boolean;
          offer_stock_deduction_on_confirm?: boolean;
          suggestion_avoid_same_lunch_category?: boolean;
          suggestion_dinner_repeat_days?: number;
          suggestion_limit_per_week?: number;
          suggestion_limit_tag_id?: string | null;
          suggestion_lunch_repeat_days?: number;
          sunrise_convention?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'household_preferences_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: true;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'household_preferences_jain_convention_fk';
            columns: ['jain_convention_code'];
            isOneToOne: false;
            referencedRelation: 'jain_conventions';
            referencedColumns: ['code'];
          },
          {
            foreignKeyName: 'household_preferences_limit_tag_fkey';
            columns: ['household_id', 'suggestion_limit_tag_id'];
            isOneToOne: false;
            referencedRelation: 'tags';
            referencedColumns: ['household_id', 'id'];
          },
        ];
      };
      household_sync: {
        Row: {
          catalogue_rev: number;
          history_rev: number;
          household_id: string;
          members_rev: number;
          plans_rev: number;
          settings_rev: number;
          sharing_rev: number;
          shopping_rev: number;
          stock_rev: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          catalogue_rev?: number;
          history_rev?: number;
          household_id: string;
          members_rev?: number;
          plans_rev?: number;
          settings_rev?: number;
          sharing_rev?: number;
          shopping_rev?: number;
          stock_rev?: number;
          updated_at?: string;
        };
        Update: {
          catalogue_rev?: number;
          history_rev?: number;
          household_id?: string;
          members_rev?: number;
          plans_rev?: number;
          settings_rev?: number;
          sharing_rev?: number;
          shopping_rev?: number;
          stock_rev?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'household_sync_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: true;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      households: {
        Row: {
          cook_holiday_weekdays: number[];
          created_at: string;
          created_by: string | null;
          id: string;
          latitude: number | null;
          location_name: string | null;
          longitude: number | null;
          name: string;
          timezone: string;
          updated_at: string;
          week_starts_on: number;
        };
        ComputedFields: never;
        Insert: {
          cook_holiday_weekdays?: number[];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          latitude?: number | null;
          location_name?: string | null;
          longitude?: number | null;
          name: string;
          timezone?: string;
          updated_at?: string;
          week_starts_on?: number;
        };
        Update: {
          cook_holiday_weekdays?: number[];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          latitude?: number | null;
          location_name?: string | null;
          longitude?: number | null;
          name?: string;
          timezone?: string;
          updated_at?: string;
          week_starts_on?: number;
        };
        Relationships: [];
      };
      inventory_categories: {
        Row: {
          created_at: string;
          household_id: string;
          id: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          household_id: string;
          id?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          household_id?: string;
          id?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'inventory_categories_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      inventory_items: {
        Row: {
          category_id: string;
          created_at: string;
          created_by: string | null;
          expiry_date: string | null;
          expiry_warning_days: number | null;
          household_id: string;
          id: string;
          is_archived: boolean;
          last_counted_at: string | null;
          min_threshold: number | null;
          name: string;
          notes: string | null;
          quantity: number | null;
          quantity_updated_at: string | null;
          reorder_quantity: number | null;
          stock_unit_id: string;
          storage_location_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          category_id: string;
          created_at?: string;
          created_by?: string | null;
          expiry_date?: string | null;
          expiry_warning_days?: number | null;
          household_id: string;
          id?: string;
          is_archived?: boolean;
          last_counted_at?: string | null;
          min_threshold?: number | null;
          name: string;
          notes?: string | null;
          quantity?: number | null;
          quantity_updated_at?: string | null;
          reorder_quantity?: number | null;
          stock_unit_id: string;
          storage_location_id?: string | null;
          updated_at?: string;
        };
        Update: {
          category_id?: string;
          created_at?: string;
          created_by?: string | null;
          expiry_date?: string | null;
          expiry_warning_days?: number | null;
          household_id?: string;
          id?: string;
          is_archived?: boolean;
          last_counted_at?: string | null;
          min_threshold?: number | null;
          name?: string;
          notes?: string | null;
          quantity?: number | null;
          quantity_updated_at?: string | null;
          reorder_quantity?: number | null;
          stock_unit_id?: string;
          storage_location_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'inventory_items_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'inventory_items_household_id_category_id_fkey';
            columns: ['household_id', 'category_id'];
            isOneToOne: false;
            referencedRelation: 'inventory_categories';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'inventory_items_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'inventory_items_household_id_storage_location_id_fkey';
            columns: ['household_id', 'storage_location_id'];
            isOneToOne: false;
            referencedRelation: 'storage_locations';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'inventory_items_stock_unit_id_fkey';
            columns: ['stock_unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['id'];
          },
        ];
      };
      item_unit_conversions: {
        Row: {
          created_at: string;
          factor_to_stock_unit: number;
          household_id: string;
          id: string;
          inventory_item_id: string;
          unit_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          factor_to_stock_unit: number;
          household_id: string;
          id?: string;
          inventory_item_id: string;
          unit_id: string;
        };
        Update: {
          created_at?: string;
          factor_to_stock_unit?: number;
          household_id?: string;
          id?: string;
          inventory_item_id?: string;
          unit_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'item_unit_conversions_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'item_unit_conversions_household_id_inventory_item_id_fkey';
            columns: ['household_id', 'inventory_item_id'];
            isOneToOne: false;
            referencedRelation: 'inventory_items';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'item_unit_conversions_unit_id_fkey';
            columns: ['unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['id'];
          },
        ];
      };
      jain_calendar_entries: {
        Row: {
          computation_version: string | null;
          computed_for: Json | null;
          convention_code: string | null;
          created_at: string;
          entry_date: string;
          household_id: string;
          id: string;
          notes: string | null;
          paksha: Database['public']['Enums']['paksha'];
          parva: Database['public']['Enums']['jain_parva'];
          source: Database['public']['Enums']['entry_source'];
          status: Database['public']['Enums']['verify_status'];
          updated_at: string;
          verified_at: string;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          computation_version?: string | null;
          computed_for?: Json | null;
          convention_code?: string | null;
          created_at?: string;
          entry_date: string;
          household_id: string;
          id?: string;
          notes?: string | null;
          paksha: Database['public']['Enums']['paksha'];
          parva: Database['public']['Enums']['jain_parva'];
          source: Database['public']['Enums']['entry_source'];
          status?: Database['public']['Enums']['verify_status'];
          updated_at?: string;
          verified_at?: string;
          verified_by?: string | null;
        };
        Update: {
          computation_version?: string | null;
          computed_for?: Json | null;
          convention_code?: string | null;
          created_at?: string;
          entry_date?: string;
          household_id?: string;
          id?: string;
          notes?: string | null;
          paksha?: Database['public']['Enums']['paksha'];
          parva?: Database['public']['Enums']['jain_parva'];
          source?: Database['public']['Enums']['entry_source'];
          status?: Database['public']['Enums']['verify_status'];
          updated_at?: string;
          verified_at?: string;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'jain_calendar_entries_convention_code_fkey';
            columns: ['convention_code'];
            isOneToOne: false;
            referencedRelation: 'jain_conventions';
            referencedColumns: ['code'];
          },
          {
            foreignKeyName: 'jain_calendar_entries_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'jain_calendar_entries_verified_by_fkey';
            columns: ['verified_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      jain_conventions: {
        Row: {
          code: string;
          description: string;
          is_implemented: boolean;
          name: string;
          rules_confirmed: boolean;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          description: string;
          is_implemented?: boolean;
          name: string;
          rules_confirmed?: boolean;
          sort_order?: number;
        };
        Update: {
          code?: string;
          description?: string;
          is_implemented?: boolean;
          name?: string;
          rules_confirmed?: boolean;
          sort_order?: number;
        };
        Relationships: [];
      };
      jain_observances: {
        Row: {
          created_at: string;
          created_by: string | null;
          household_id: string;
          id: string;
          name: string;
          notes: string | null;
          observance_date: string;
          source: Database['public']['Enums']['entry_source'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          household_id: string;
          id?: string;
          name: string;
          notes?: string | null;
          observance_date: string;
          source: Database['public']['Enums']['entry_source'];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          household_id?: string;
          id?: string;
          name?: string;
          notes?: string | null;
          observance_date?: string;
          source?: Database['public']['Enums']['entry_source'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'jain_observances_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'jain_observances_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      meal_plan_items: {
        Row: {
          created_at: string;
          custom_name: string | null;
          dish_id: string | null;
          household_id: string;
          id: string;
          meal_plan_id: string;
          position: number;
          role: Database['public']['Enums']['item_role'];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          custom_name?: string | null;
          dish_id?: string | null;
          household_id: string;
          id?: string;
          meal_plan_id: string;
          position?: number;
          role: Database['public']['Enums']['item_role'];
        };
        Update: {
          created_at?: string;
          custom_name?: string | null;
          dish_id?: string | null;
          household_id?: string;
          id?: string;
          meal_plan_id?: string;
          position?: number;
          role?: Database['public']['Enums']['item_role'];
        };
        Relationships: [
          {
            foreignKeyName: 'meal_plan_items_household_id_dish_id_fkey';
            columns: ['household_id', 'dish_id'];
            isOneToOne: false;
            referencedRelation: 'dishes';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'meal_plan_items_household_id_meal_plan_id_fkey';
            columns: ['household_id', 'meal_plan_id'];
            isOneToOne: false;
            referencedRelation: 'meal_plans';
            referencedColumns: ['household_id', 'id'];
          },
        ];
      };
      meal_plans: {
        Row: {
          approval: Database['public']['Enums']['plan_approval'];
          created_at: string;
          created_by: string | null;
          household_id: string;
          id: string;
          notes: string | null;
          plan_date: string;
          slot: Database['public']['Enums']['meal_slot'];
          source: Database['public']['Enums']['plan_source'];
          status: Database['public']['Enums']['meal_status'];
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          approval?: Database['public']['Enums']['plan_approval'];
          created_at?: string;
          created_by?: string | null;
          household_id: string;
          id?: string;
          notes?: string | null;
          plan_date: string;
          slot: Database['public']['Enums']['meal_slot'];
          source?: Database['public']['Enums']['plan_source'];
          status?: Database['public']['Enums']['meal_status'];
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          approval?: Database['public']['Enums']['plan_approval'];
          created_at?: string;
          created_by?: string | null;
          household_id?: string;
          id?: string;
          notes?: string | null;
          plan_date?: string;
          slot?: Database['public']['Enums']['meal_slot'];
          source?: Database['public']['Enums']['plan_source'];
          status?: Database['public']['Enums']['meal_status'];
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'meal_plans_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meal_plans_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meal_plans_updated_by_fkey';
            columns: ['updated_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      meal_rules: {
        Row: {
          created_at: string;
          created_by: string | null;
          effect: Database['public']['Enums']['rule_effect'];
          event_type: Database['public']['Enums']['holiday_type'] | null;
          household_id: string;
          id: string;
          is_active: boolean;
          name: string;
          paksha: Database['public']['Enums']['paksha'] | null;
          parva: Database['public']['Enums']['jain_parva'] | null;
          slot: Database['public']['Enums']['meal_slot'] | null;
          status_value: Database['public']['Enums']['meal_status'] | null;
          target_category_id: string | null;
          target_dish_id: string | null;
          target_tag_id: string | null;
          target_type: Database['public']['Enums']['rule_target'] | null;
          trigger: Database['public']['Enums']['rule_trigger'];
          updated_at: string;
          weekday: number | null;
          weight: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          effect: Database['public']['Enums']['rule_effect'];
          event_type?: Database['public']['Enums']['holiday_type'] | null;
          household_id: string;
          id?: string;
          is_active?: boolean;
          name: string;
          paksha?: Database['public']['Enums']['paksha'] | null;
          parva?: Database['public']['Enums']['jain_parva'] | null;
          slot?: Database['public']['Enums']['meal_slot'] | null;
          status_value?: Database['public']['Enums']['meal_status'] | null;
          target_category_id?: string | null;
          target_dish_id?: string | null;
          target_tag_id?: string | null;
          target_type?: Database['public']['Enums']['rule_target'] | null;
          trigger: Database['public']['Enums']['rule_trigger'];
          updated_at?: string;
          weekday?: number | null;
          weight?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          effect?: Database['public']['Enums']['rule_effect'];
          event_type?: Database['public']['Enums']['holiday_type'] | null;
          household_id?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          paksha?: Database['public']['Enums']['paksha'] | null;
          parva?: Database['public']['Enums']['jain_parva'] | null;
          slot?: Database['public']['Enums']['meal_slot'] | null;
          status_value?: Database['public']['Enums']['meal_status'] | null;
          target_category_id?: string | null;
          target_dish_id?: string | null;
          target_tag_id?: string | null;
          target_type?: Database['public']['Enums']['rule_target'] | null;
          trigger?: Database['public']['Enums']['rule_trigger'];
          updated_at?: string;
          weekday?: number | null;
          weight?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'meal_rules_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meal_rules_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meal_rules_household_id_target_category_id_fkey';
            columns: ['household_id', 'target_category_id'];
            isOneToOne: false;
            referencedRelation: 'categories';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'meal_rules_household_id_target_dish_id_fkey';
            columns: ['household_id', 'target_dish_id'];
            isOneToOne: false;
            referencedRelation: 'dishes';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'meal_rules_household_id_target_tag_id_fkey';
            columns: ['household_id', 'target_tag_id'];
            isOneToOne: false;
            referencedRelation: 'tags';
            referencedColumns: ['household_id', 'id'];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          display_name: string | null;
          id: string;
          last_household_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          display_name?: string | null;
          id: string;
          last_household_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          display_name?: string | null;
          id?: string;
          last_household_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_last_household_id_fkey';
            columns: ['last_household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      public_holidays: {
        Row: {
          created_at: string;
          description: string | null;
          holiday_date: string;
          id: string;
          is_verified: boolean;
          name: string;
          region_code: string;
          source_id: string;
          type: Database['public']['Enums']['holiday_type'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string | null;
          holiday_date: string;
          id?: string;
          is_verified: boolean;
          name: string;
          region_code: string;
          source_id: string;
          type: Database['public']['Enums']['holiday_type'];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          description?: string | null;
          holiday_date?: string;
          id?: string;
          is_verified?: boolean;
          name?: string;
          region_code?: string;
          source_id?: string;
          type?: Database['public']['Enums']['holiday_type'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'public_holidays_source_id_fkey';
            columns: ['source_id'];
            isOneToOne: false;
            referencedRelation: 'holiday_sources';
            referencedColumns: ['id'];
          },
        ];
      };
      saved_combination_items: {
        Row: {
          combination_id: string;
          custom_name: string | null;
          dish_id: string | null;
          household_id: string;
          id: string;
          position: number;
          role: Database['public']['Enums']['item_role'];
        };
        ComputedFields: never;
        Insert: {
          combination_id: string;
          custom_name?: string | null;
          dish_id?: string | null;
          household_id: string;
          id?: string;
          position?: number;
          role: Database['public']['Enums']['item_role'];
        };
        Update: {
          combination_id?: string;
          custom_name?: string | null;
          dish_id?: string | null;
          household_id?: string;
          id?: string;
          position?: number;
          role?: Database['public']['Enums']['item_role'];
        };
        Relationships: [
          {
            foreignKeyName: 'saved_combination_items_household_id_combination_id_fkey';
            columns: ['household_id', 'combination_id'];
            isOneToOne: false;
            referencedRelation: 'saved_combinations';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'saved_combination_items_household_id_dish_id_fkey';
            columns: ['household_id', 'dish_id'];
            isOneToOne: false;
            referencedRelation: 'dishes';
            referencedColumns: ['household_id', 'id'];
          },
        ];
      };
      saved_combinations: {
        Row: {
          created_at: string;
          created_by: string | null;
          household_id: string;
          id: string;
          name: string;
          slot: Database['public']['Enums']['meal_slot'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          household_id: string;
          id?: string;
          name: string;
          slot: Database['public']['Enums']['meal_slot'];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          household_id?: string;
          id?: string;
          name?: string;
          slot?: Database['public']['Enums']['meal_slot'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'saved_combinations_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'saved_combinations_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      shopping_list_items: {
        Row: {
          added_by: string | null;
          created_at: string;
          custom_name: string | null;
          household_id: string;
          id: string;
          inventory_item_id: string | null;
          list_id: string;
          notes: string | null;
          purchased_at: string | null;
          purchased_by: string | null;
          purchased_quantity: number | null;
          purchased_unit_id: string | null;
          quantity: number | null;
          requirement_from: string | null;
          requirement_to: string | null;
          source: string;
          status: string;
          stock_transaction_id: string | null;
          unit_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          added_by?: string | null;
          created_at?: string;
          custom_name?: string | null;
          household_id: string;
          id?: string;
          inventory_item_id?: string | null;
          list_id: string;
          notes?: string | null;
          purchased_at?: string | null;
          purchased_by?: string | null;
          purchased_quantity?: number | null;
          purchased_unit_id?: string | null;
          quantity?: number | null;
          requirement_from?: string | null;
          requirement_to?: string | null;
          source?: string;
          status?: string;
          stock_transaction_id?: string | null;
          unit_id?: string | null;
          updated_at?: string;
        };
        Update: {
          added_by?: string | null;
          created_at?: string;
          custom_name?: string | null;
          household_id?: string;
          id?: string;
          inventory_item_id?: string | null;
          list_id?: string;
          notes?: string | null;
          purchased_at?: string | null;
          purchased_by?: string | null;
          purchased_quantity?: number | null;
          purchased_unit_id?: string | null;
          quantity?: number | null;
          requirement_from?: string | null;
          requirement_to?: string | null;
          source?: string;
          status?: string;
          stock_transaction_id?: string | null;
          unit_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shopping_list_items_added_by_fkey';
            columns: ['added_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shopping_list_items_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shopping_list_items_household_id_inventory_item_id_fkey';
            columns: ['household_id', 'inventory_item_id'];
            isOneToOne: false;
            referencedRelation: 'inventory_items';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'shopping_list_items_household_id_list_id_fkey';
            columns: ['household_id', 'list_id'];
            isOneToOne: false;
            referencedRelation: 'shopping_lists';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'shopping_list_items_purchased_by_fkey';
            columns: ['purchased_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shopping_list_items_purchased_unit_id_fkey';
            columns: ['purchased_unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shopping_list_items_stock_transaction_id_fkey';
            columns: ['stock_transaction_id'];
            isOneToOne: false;
            referencedRelation: 'stock_transactions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shopping_list_items_unit_id_fkey';
            columns: ['unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['id'];
          },
        ];
      };
      shopping_lists: {
        Row: {
          archived_at: string | null;
          created_at: string;
          created_by: string | null;
          household_id: string;
          id: string;
          is_default: boolean;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          household_id: string;
          id?: string;
          is_default?: boolean;
          name: string;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          household_id?: string;
          id?: string;
          is_default?: boolean;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'shopping_lists_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'shopping_lists_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      stock_transactions: {
        Row: {
          cooking_history_id: string | null;
          created_at: string;
          created_by: string | null;
          expiry_date_set: string | null;
          household_id: string;
          id: string;
          inventory_item_id: string;
          note: string | null;
          quantity_after: number;
          quantity_before: number | null;
          quantity_delta: number;
          quantity_entered: number | null;
          reason: string;
          shopping_list_item_id: string | null;
          stock_unit_id: string;
          type: string;
          unit_entered_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          cooking_history_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          expiry_date_set?: string | null;
          household_id: string;
          id?: string;
          inventory_item_id: string;
          note?: string | null;
          quantity_after: number;
          quantity_before?: number | null;
          quantity_delta: number;
          quantity_entered?: number | null;
          reason?: string;
          shopping_list_item_id?: string | null;
          stock_unit_id: string;
          type: string;
          unit_entered_id?: string | null;
        };
        Update: {
          cooking_history_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          expiry_date_set?: string | null;
          household_id?: string;
          id?: string;
          inventory_item_id?: string;
          note?: string | null;
          quantity_after?: number;
          quantity_before?: number | null;
          quantity_delta?: number;
          quantity_entered?: number | null;
          reason?: string;
          shopping_list_item_id?: string | null;
          stock_unit_id?: string;
          type?: string;
          unit_entered_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'stock_transactions_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_transactions_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_transactions_household_id_inventory_item_id_fkey';
            columns: ['household_id', 'inventory_item_id'];
            isOneToOne: false;
            referencedRelation: 'inventory_items';
            referencedColumns: ['household_id', 'id'];
          },
          {
            foreignKeyName: 'stock_transactions_shopping_line_fk';
            columns: ['shopping_list_item_id'];
            isOneToOne: false;
            referencedRelation: 'shopping_list_items';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_transactions_stock_unit_id_fkey';
            columns: ['stock_unit_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'stock_transactions_unit_entered_id_fkey';
            columns: ['unit_entered_id'];
            isOneToOne: false;
            referencedRelation: 'units';
            referencedColumns: ['id'];
          },
        ];
      };
      storage_locations: {
        Row: {
          created_at: string;
          household_id: string;
          id: string;
          name: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          household_id: string;
          id?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          household_id?: string;
          id?: string;
          name?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'storage_locations_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      tags: {
        Row: {
          color: string;
          created_at: string;
          household_id: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          color?: string;
          created_at?: string;
          household_id: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          household_id?: string;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'tags_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
      units: {
        Row: {
          code: string | null;
          created_at: string;
          dimension: string;
          household_id: string | null;
          id: string;
          name: string;
          sort_order: number;
          to_base_factor: number | null;
        };
        ComputedFields: never;
        Insert: {
          code?: string | null;
          created_at?: string;
          dimension?: string;
          household_id?: string | null;
          id?: string;
          name: string;
          sort_order?: number;
          to_base_factor?: number | null;
        };
        Update: {
          code?: string | null;
          created_at?: string;
          dimension?: string;
          household_id?: string | null;
          id?: string;
          name?: string;
          sort_order?: number;
          to_base_factor?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'units_household_id_fkey';
            columns: ['household_id'];
            isOneToOne: false;
            referencedRelation: 'households';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      accept_invite: { Args: { p_token: string }; Returns: Json };
      add_shopping_items: {
        Args: {
          p_from?: string;
          p_items: Json;
          p_list: string;
          p_source?: string;
          p_to?: string;
        };
        Returns: Json;
      };
      approve_meal_plans: {
        Args: { p_household: string; p_plans: Json };
        Returns: Json;
      };
      can_edit_inventory: { Args: { hid: string }; Returns: boolean };
      can_manage_stock: { Args: { hid: string }; Returns: boolean };
      change_stock_unit: {
        Args: { p_item: string; p_new_quantity?: number; p_unit: string };
        Returns: undefined;
      };
      confirm_cooking: {
        Args: {
          p_date: string;
          p_expected_updated_at?: string;
          p_household: string;
          p_items?: Json;
          p_notes?: string;
          p_outcome: Database['public']['Enums']['cooked_status'];
          p_plan_updated_at?: string;
          p_slot: Database['public']['Enums']['meal_slot'];
        };
        Returns: Json;
      };
      confirm_purchase: {
        Args: {
          p_line: string;
          p_link_item?: string;
          p_new_item?: Json;
          p_note?: string;
          p_quantity?: number;
          p_unit?: string;
          p_update_stock?: boolean;
        };
        Returns: Json;
      };
      cook_end_session: { Args: { p_session: string }; Returns: undefined };
      cook_get_menu: { Args: { p_session: string }; Returns: Json };
      cook_open_session: {
        Args: { p_pin?: string; p_token: string };
        Returns: Json;
      };
      create_cook_link: {
        Args: {
          p_expires_at?: string;
          p_household: string;
          p_label: string;
          p_pin?: string;
          p_show_prep_notes?: boolean;
          p_upcoming_days?: number;
        };
        Returns: Json;
      };
      create_household: {
        Args: {
          p_latitude?: number;
          p_location_name?: string;
          p_longitude?: number;
          p_name: string;
          p_timezone?: string;
        };
        Returns: string;
      };
      create_invite: {
        Args: {
          p_expires_in_days?: number;
          p_household: string;
          p_max_uses?: number;
          p_role?: Database['public']['Enums']['member_role'];
        };
        Returns: Json;
      };
      deduct_cooking_ingredients: {
        Args: {
          p_expected_updated_at?: string;
          p_history: string;
          p_lines: Json;
        };
        Returns: Json;
      };
      duplicate_meal_plans: {
        Args: {
          p_days?: number;
          p_dry_run?: boolean;
          p_from: string;
          p_household: string;
          p_overwrite?: boolean;
          p_to: string;
        };
        Returns: Json;
      };
      has_role: {
        Args: {
          hid: string;
          roles: Database['public']['Enums']['member_role'][];
        };
        Returns: boolean;
      };
      import_jain_calendar: {
        Args: { p_dry_run?: boolean; p_household: string; p_rows: Json };
        Returns: Json;
      };
      invite_preview: { Args: { p_token: string }; Returns: Json };
      is_member: { Args: { hid: string }; Returns: boolean };
      mm_apply_stock_change:
        | {
            Args: {
              p_expiry: string;
              p_item: string;
              p_line: string;
              p_note: string;
              p_quantity: number;
              p_reason: string;
              p_type: string;
              p_unit: string;
            };
            Returns: {
              cooking_history_id: string | null;
              created_at: string;
              created_by: string | null;
              expiry_date_set: string | null;
              household_id: string;
              id: string;
              inventory_item_id: string;
              note: string | null;
              quantity_after: number;
              quantity_before: number | null;
              quantity_delta: number;
              quantity_entered: number | null;
              reason: string;
              shopping_list_item_id: string | null;
              stock_unit_id: string;
              type: string;
              unit_entered_id: string | null;
            };
            SetofOptions: {
              from: '*';
              to: 'stock_transactions';
              isOneToOne: true;
              isSetofReturn: false;
            };
          }
        | {
            Args: {
              p_expiry: string;
              p_history: string;
              p_item: string;
              p_line: string;
              p_note: string;
              p_quantity: number;
              p_reason: string;
              p_type: string;
              p_unit: string;
            };
            Returns: {
              cooking_history_id: string | null;
              created_at: string;
              created_by: string | null;
              expiry_date_set: string | null;
              household_id: string;
              id: string;
              inventory_item_id: string;
              note: string | null;
              quantity_after: number;
              quantity_before: number | null;
              quantity_delta: number;
              quantity_entered: number | null;
              reason: string;
              shopping_list_item_id: string | null;
              stock_unit_id: string;
              type: string;
              unit_entered_id: string | null;
            };
            SetofOptions: {
              from: '*';
              to: 'stock_transactions';
              isOneToOne: true;
              isSetofReturn: false;
            };
          };
      mm_check_pin: { Args: { p_pin: string }; Returns: undefined };
      mm_cook_link_admin: {
        Args: { p_link: string };
        Returns: {
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          failed_pin_attempts: number;
          has_pin: boolean | null;
          household_id: string;
          id: string;
          label: string;
          last_used_at: string | null;
          locked_until: string | null;
          pin_hash: string | null;
          revoked_at: string | null;
          show_prep_notes: boolean;
          token_hash: string;
          upcoming_days: number;
          updated_at: string;
        };
        SetofOptions: {
          from: '*';
          to: 'cook_access_links';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mm_find_invite: {
        Args: { p_lock: boolean; p_token: string };
        Returns: {
          created_at: string;
          created_by: string | null;
          expires_at: string;
          household_id: string;
          id: string;
          last_used_at: string | null;
          max_uses: number;
          revoked_at: string | null;
          role: Database['public']['Enums']['member_role'];
          token_hash: string;
          use_count: number;
        };
        SetofOptions: {
          from: '*';
          to: 'household_invites';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      mm_hash_token: { Args: { p_token: string }; Returns: string };
      mm_household_today: { Args: { p_household: string }; Returns: string };
      mm_is_low_or_out: {
        Args: { p_min: number; p_quantity: number };
        Returns: boolean;
      };
      mm_new_token: { Args: Record<PropertyKey, never>; Returns: string };
      mm_to_stock_unit: {
        Args: { p_item: string; p_quantity: number; p_unit: string };
        Returns: number;
      };
      mm_unit_usable: { Args: { hid: string; uid: string }; Returns: boolean };
      record_stock_transaction: {
        Args: {
          p_expiry_date?: string;
          p_item: string;
          p_note?: string;
          p_quantity: number;
          p_type: string;
          p_unit: string;
        };
        Returns: Json;
      };
      reorder_categories: {
        Args: { p_category_ids: string[]; p_household: string };
        Returns: undefined;
      };
      revoke_cook_link: { Args: { p_link: string }; Returns: undefined };
      revoke_invite: { Args: { p_invite: string }; Returns: undefined };
      save_combination: {
        Args: {
          p_household: string;
          p_id?: string;
          p_items: Json;
          p_name: string;
          p_slot: Database['public']['Enums']['meal_slot'];
        };
        Returns: string;
      };
      save_suggested_plans: {
        Args: {
          p_household: string;
          p_plans: Json;
          p_source: Database['public']['Enums']['plan_source'];
        };
        Returns: Json;
      };
      seed_dish_catalogue: { Args: { p_household: string }; Returns: undefined };
      seed_kitchen_stock: { Args: { p_household: string }; Returns: undefined };
      seed_shopping_and_ingredients: {
        Args: { p_household: string };
        Returns: undefined;
      };
      seed_suggestion_settings: {
        Args: { p_household: string };
        Returns: undefined;
      };
      set_cook_link_pin: {
        Args: { p_link: string; p_pin: string };
        Returns: undefined;
      };
      shares_household_with: { Args: { other: string }; Returns: boolean };
      update_cook_link: {
        Args: {
          p_expires_at?: string;
          p_label: string;
          p_link: string;
          p_show_prep_notes: boolean;
          p_upcoming_days: number;
        };
        Returns: undefined;
      };
      upsert_meal_plan: {
        Args: {
          p_approval?: Database['public']['Enums']['plan_approval'];
          p_confirm_overwrite?: boolean;
          p_date: string;
          p_expected_updated_at?: string;
          p_household: string;
          p_items?: Json;
          p_notes?: string;
          p_slot: Database['public']['Enums']['meal_slot'];
          p_status: Database['public']['Enums']['meal_status'];
        };
        Returns: string;
      };
      write_meal_plan: {
        Args: {
          p_approval: Database['public']['Enums']['plan_approval'];
          p_date: string;
          p_existing_id: string;
          p_household: string;
          p_items: Json;
          p_notes: string;
          p_slot: Database['public']['Enums']['meal_slot'];
          p_source: Database['public']['Enums']['plan_source'];
          p_status: Database['public']['Enums']['meal_status'];
        };
        Returns: string;
      };
    };
    Enums: {
      category_role: 'lunch_primary' | 'accompaniment' | 'dinner' | 'general';
      cooked_status: 'cooked_as_planned' | 'partially_cooked' | 'menu_changed' | 'not_cooked';
      entry_source: 'computed' | 'imported' | 'manual';
      holiday_type:
        'national' | 'central_gazetted' | 'state_public' | 'optional' | 'festival' | 'bank';
      item_role: 'primary' | 'accompaniment' | 'dinner_dish';
      jain_parva: 'pacham' | 'atham' | 'chovdas';
      meal_slot: 'lunch' | 'dinner';
      meal_status:
        | 'planned'
        | 'unplanned'
        | 'cook_holiday'
        | 'outside_food'
        | 'skipped'
        | 'fasting'
        | 'special';
      member_role: 'admin' | 'member' | 'cook';
      paksha: 'sud' | 'vad';
      plan_approval: 'draft' | 'approved';
      plan_source: 'manual' | 'quick_suggestion' | 'fill_week' | 'random' | 'duplicated';
      rule_effect: 'exclude' | 'prefer' | 'set_status';
      rule_target: 'tag' | 'category' | 'dish';
      rule_trigger: 'always' | 'jain_parva' | 'weekday' | 'calendar_event';
      verify_status: 'provisional' | 'needs_review' | 'verified';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      category_role: ['lunch_primary', 'accompaniment', 'dinner', 'general'],
      cooked_status: ['cooked_as_planned', 'partially_cooked', 'menu_changed', 'not_cooked'],
      entry_source: ['computed', 'imported', 'manual'],
      holiday_type: [
        'national',
        'central_gazetted',
        'state_public',
        'optional',
        'festival',
        'bank',
      ],
      item_role: ['primary', 'accompaniment', 'dinner_dish'],
      jain_parva: ['pacham', 'atham', 'chovdas'],
      meal_slot: ['lunch', 'dinner'],
      meal_status: [
        'planned',
        'unplanned',
        'cook_holiday',
        'outside_food',
        'skipped',
        'fasting',
        'special',
      ],
      member_role: ['admin', 'member', 'cook'],
      paksha: ['sud', 'vad'],
      plan_approval: ['draft', 'approved'],
      plan_source: ['manual', 'quick_suggestion', 'fill_week', 'random', 'duplicated'],
      rule_effect: ['exclude', 'prefer', 'set_status'],
      rule_target: ['tag', 'category', 'dish'],
      rule_trigger: ['always', 'jain_parva', 'weekday', 'calendar_event'],
      verify_status: ['provisional', 'needs_review', 'verified'],
    },
  },
} as const;
