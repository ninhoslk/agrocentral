export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      activities: {
        Row: {
          activity_type_id: string
          archived_at: string | null
          area_worked_ha: number | null
          created_at: string
          created_by: string | null
          ended_at: string | null
          equipment_id: string | null
          farm_id: string
          field_id: string | null
          id: string
          inputs_cost: number
          is_demo: boolean
          labor_cost: number
          notes: string | null
          organization_id: string
          other_cost: number
          responsible_employee_id: string | null
          season_id: string | null
          started_at: string
          status: string
          team_id: string | null
          title: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          activity_type_id: string
          archived_at?: string | null
          area_worked_ha?: number | null
          created_at?: string
          created_by?: string | null
          ended_at?: string | null
          equipment_id?: string | null
          farm_id: string
          field_id?: string | null
          id?: string
          inputs_cost?: number
          is_demo?: boolean
          labor_cost?: number
          notes?: string | null
          organization_id: string
          other_cost?: number
          responsible_employee_id?: string | null
          season_id?: string | null
          started_at: string
          status?: string
          team_id?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activity_type_id?: string
          archived_at?: string | null
          area_worked_ha?: number | null
          created_at?: string
          created_by?: string | null
          ended_at?: string | null
          equipment_id?: string | null
          farm_id?: string
          field_id?: string | null
          id?: string
          inputs_cost?: number
          is_demo?: boolean
          labor_cost?: number
          notes?: string | null
          organization_id?: string
          other_cost?: number
          responsible_employee_id?: string | null
          season_id?: string | null
          started_at?: string
          status?: string
          team_id?: string | null
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activities_activity_type_id_fkey"
            columns: ["activity_type_id"]
            isOneToOne: false
            referencedRelation: "activity_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_organization_id_equipment_id_fkey"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "activities_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "activities_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "activities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_organization_id_responsible_employee_id_fkey"
            columns: ["organization_id", "responsible_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "activities_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "activities_organization_id_team_id_fkey"
            columns: ["organization_id", "team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      activity_inputs: {
        Row: {
          activity_id: string
          created_at: string
          created_by: string | null
          dose_per_ha: number | null
          farm_id: string | null
          id: string
          is_demo: boolean
          item_id: string
          notes: string | null
          organization_id: string
          quantity: number
          stock_movement_id: string | null
          total_cost: number | null
          unit_cost: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          activity_id: string
          created_at?: string
          created_by?: string | null
          dose_per_ha?: number | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          item_id: string
          notes?: string | null
          organization_id: string
          quantity: number
          stock_movement_id?: string | null
          total_cost?: number | null
          unit_cost?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activity_id?: string
          created_at?: string
          created_by?: string | null
          dose_per_ha?: number | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          item_id?: string
          notes?: string | null
          organization_id?: string
          quantity?: number
          stock_movement_id?: string | null
          total_cost?: number | null
          unit_cost?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_inputs_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "activity_inputs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_inputs_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "activity_inputs_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "activity_inputs_stock_movement_id_fkey"
            columns: ["stock_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_types: {
        Row: {
          color: string | null
          created_at: string
          id: string
          name: string
          organization_id: string | null
          slug: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          id?: string
          name: string
          organization_id?: string | null
          slug?: string | null
        }
        Update: {
          color?: string | null
          created_at?: string
          id?: string
          name?: string
          organization_id?: string | null
          slug?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_types_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_requests: {
        Row: {
          answer: string | null
          context_date: string | null
          created_at: string
          duration_ms: number | null
          error: string | null
          farm_id: string | null
          id: string
          input_chars: number | null
          kind: string
          model: string | null
          organization_id: string
          output_chars: number | null
          provider: string | null
          question: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          context_date?: string | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          farm_id?: string | null
          id?: string
          input_chars?: number | null
          kind: string
          model?: string | null
          organization_id: string
          output_chars?: number | null
          provider?: string | null
          question?: string | null
          status: string
          user_id?: string
        }
        Update: {
          answer?: string | null
          context_date?: string | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          farm_id?: string | null
          id?: string
          input_chars?: number | null
          kind?: string
          model?: string | null
          organization_id?: string
          output_chars?: number | null
          provider?: string | null
          question?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_settings: {
        Row: {
          highlight_days: number
          organization_id: string
          payment_approval_min: number
          payment_approver_roles: Database["public"]["Enums"]["app_role"][]
          purchase_approver_roles: Database["public"]["Enums"]["app_role"][]
          purchase_manager_limit: number
          review_horizon_days: number
          updated_at: string
          updated_by: string | null
          weekly_review_dow: number
          weekly_review_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          highlight_days?: number
          organization_id: string
          payment_approval_min?: number
          payment_approver_roles?: Database["public"]["Enums"]["app_role"][]
          purchase_approver_roles?: Database["public"]["Enums"]["app_role"][]
          purchase_manager_limit?: number
          review_horizon_days?: number
          updated_at?: string
          updated_by?: string | null
          weekly_review_dow?: number
          weekly_review_enabled?: boolean
        }
        Update: {
          highlight_days?: number
          organization_id?: string
          payment_approval_min?: number
          payment_approver_roles?: Database["public"]["Enums"]["app_role"][]
          purchase_approver_roles?: Database["public"]["Enums"]["app_role"][]
          purchase_manager_limit?: number
          review_horizon_days?: number
          updated_at?: string
          updated_by?: string | null
          weekly_review_dow?: number
          weekly_review_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "approval_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor: string | null
          at: string
          id: number
          new_data: Json | null
          old_data: Json | null
          organization_id: string | null
          record_id: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          organization_id?: string | null
          record_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor?: string | null
          at?: string
          id?: never
          new_data?: Json | null
          old_data?: Json | null
          organization_id?: string | null
          record_id?: string | null
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_connections: {
        Row: {
          consent_expires_at: string | null
          created_at: string
          created_by: string | null
          environment: string
          error: string | null
          id: string
          institution: string
          last_sync_at: string | null
          organization_id: string
          provider: string
          provider_item_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          consent_expires_at?: string | null
          created_at?: string
          created_by?: string | null
          environment?: string
          error?: string | null
          id?: string
          institution: string
          last_sync_at?: string | null
          organization_id: string
          provider?: string
          provider_item_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          consent_expires_at?: string | null
          created_at?: string
          created_by?: string | null
          environment?: string
          error?: string | null
          id?: string
          institution?: string
          last_sync_at?: string | null
          organization_id?: string
          provider?: string
          provider_item_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      bank_statement_imports: {
        Row: {
          account_id: string
          created_at: string
          created_by: string | null
          duplicate_rows: number
          file_hash: string | null
          file_name: string | null
          id: string
          new_rows: number
          organization_id: string
          period_end: string | null
          period_start: string | null
          source: string
          total_rows: number
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          created_by?: string | null
          duplicate_rows?: number
          file_hash?: string | null
          file_name?: string | null
          id?: string
          new_rows?: number
          organization_id: string
          period_end?: string | null
          period_start?: string | null
          source: string
          total_rows?: number
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string | null
          duplicate_rows?: number
          file_hash?: string | null
          file_name?: string | null
          id?: string
          new_rows?: number
          organization_id?: string
          period_end?: string | null
          period_start?: string | null
          source?: string
          total_rows?: number
        }
        Relationships: [
          {
            foreignKeyName: "bank_statement_imports_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "bank_statement_imports_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      bank_transactions: {
        Row: {
          account_id: string
          amount: number
          created_at: string
          description: string
          document: string | null
          fingerprint: string
          id: string
          import_id: string | null
          note: string | null
          organization_id: string
          possible_duplicate: boolean
          posted_at: string
          provider_id: string | null
          reconciled_at: string | null
          reconciled_by: string | null
          status: string
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id: string
          amount: number
          created_at?: string
          description: string
          document?: string | null
          fingerprint: string
          id?: string
          import_id?: string | null
          note?: string | null
          organization_id: string
          possible_duplicate?: boolean
          posted_at: string
          provider_id?: string | null
          reconciled_at?: string | null
          reconciled_by?: string | null
          status?: string
          transaction_id?: string | null
        }
        Update: {
          account_id?: string
          amount?: number
          created_at?: string
          description?: string
          document?: string | null
          fingerprint?: string
          id?: string
          import_id?: string | null
          note?: string | null
          organization_id?: string
          possible_duplicate?: boolean
          posted_at?: string
          provider_id?: string | null
          reconciled_at?: string | null
          reconciled_by?: string | null
          status?: string
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bank_transactions_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "bank_transactions_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "bank_transactions_organization_id_import_id_fkey"
            columns: ["organization_id", "import_id"]
            isOneToOne: false
            referencedRelation: "bank_statement_imports"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "bank_transactions_organization_id_transaction_id_fkey"
            columns: ["organization_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "bank_transactions_organization_id_transaction_id_fkey"
            columns: ["organization_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions_v"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      budget_lines: {
        Row: {
          activity_id: string | null
          actual_date: string | null
          archived_at: string | null
          category_id: string
          contact_id: string | null
          created_at: string
          created_by: string | null
          crop_id: string | null
          description: string
          equipment_id: string | null
          expense_type: string
          farm_id: string | null
          field_id: string | null
          id: string
          installments: number
          inventory_item_id: string | null
          is_demo: boolean
          is_extraordinary: boolean
          kind: string
          notes: string | null
          organization_id: string
          payment_method: string | null
          payment_terms: string | null
          planned_date: string
          quantity: number
          recurrence: string
          recurrence_group: string | null
          season_id: string | null
          status: string
          subcategory: string | null
          total_amount: number | null
          unit: string | null
          unit_price: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          actual_date?: string | null
          archived_at?: string | null
          category_id: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          crop_id?: string | null
          description: string
          equipment_id?: string | null
          expense_type?: string
          farm_id?: string | null
          field_id?: string | null
          id?: string
          installments?: number
          inventory_item_id?: string | null
          is_demo?: boolean
          is_extraordinary?: boolean
          kind?: string
          notes?: string | null
          organization_id: string
          payment_method?: string | null
          payment_terms?: string | null
          planned_date: string
          quantity?: number
          recurrence?: string
          recurrence_group?: string | null
          season_id?: string | null
          status?: string
          subcategory?: string | null
          total_amount?: never
          unit?: string | null
          unit_price: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activity_id?: string | null
          actual_date?: string | null
          archived_at?: string | null
          category_id?: string
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          crop_id?: string | null
          description?: string
          equipment_id?: string | null
          expense_type?: string
          farm_id?: string | null
          field_id?: string | null
          id?: string
          installments?: number
          inventory_item_id?: string | null
          is_demo?: boolean
          is_extraordinary?: boolean
          kind?: string
          notes?: string | null
          organization_id?: string
          payment_method?: string | null
          payment_terms?: string | null
          planned_date?: string
          quantity?: number
          recurrence?: string
          recurrence_group?: string | null
          season_id?: string | null
          status?: string
          subcategory?: string | null
          total_amount?: never
          unit?: string | null
          unit_price?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "budget_lines_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "financial_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_lines_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_contact_id_fkey"
            columns: ["organization_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_equipment_id_fkey"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_inventory_item_id_fkey"
            columns: ["organization_id", "inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_inventory_item_id_fkey"
            columns: ["organization_id", "inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      budget_scenarios: {
        Row: {
          category_pct: NonNullable<Json>
          cost_pct: number
          created_at: string
          created_by: string | null
          extra_investment: number
          farm_id: string | null
          id: string
          is_demo: boolean
          kind: string
          name: string
          notes: string | null
          organization_id: string
          price_pct: number
          season_id: string | null
          updated_at: string
          updated_by: string | null
          yield_pct: number
        }
        ComputedFields: never
        Insert: {
          category_pct?: NonNullable<Json>
          cost_pct?: number
          created_at?: string
          created_by?: string | null
          extra_investment?: number
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          name: string
          notes?: string | null
          organization_id: string
          price_pct?: number
          season_id?: string | null
          updated_at?: string
          updated_by?: string | null
          yield_pct?: number
        }
        Update: {
          category_pct?: NonNullable<Json>
          cost_pct?: number
          created_at?: string
          created_by?: string | null
          extra_investment?: number
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          name?: string
          notes?: string | null
          organization_id?: string
          price_pct?: number
          season_id?: string | null
          updated_at?: string
          updated_by?: string | null
          yield_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "budget_scenarios_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_scenarios_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_scenarios_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      commodity_balances: {
        Row: {
          commodity: string
          country_code: string
          country_name: string
          data_kind: string
          fetched_at: string
          market_year: number
          metric: string
          release: string | null
          source: string
          source_url: string | null
          unit: string
          value: number
        }
        ComputedFields: never
        Insert: {
          commodity: string
          country_code: string
          country_name: string
          data_kind: string
          fetched_at?: string
          market_year: number
          metric: string
          release?: string | null
          source: string
          source_url?: string | null
          unit: string
          value: number
        }
        Update: {
          commodity?: string
          country_code?: string
          country_name?: string
          data_kind?: string
          fetched_at?: string
          market_year?: number
          metric?: string
          release?: string | null
          source?: string
          source_url?: string | null
          unit?: string
          value?: number
        }
        Relationships: []
      }
      contacts: {
        Row: {
          archived_at: string | null
          city: string | null
          created_at: string
          created_by: string | null
          document: string | null
          email: string | null
          id: string
          is_demo: boolean
          kind: string
          name: string
          notes: string | null
          organization_id: string
          phone: string | null
          state: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          document?: string | null
          email?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          name: string
          notes?: string | null
          organization_id: string
          phone?: string | null
          state?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          document?: string | null
          email?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          name?: string
          notes?: string | null
          organization_id?: string
          phone?: string | null
          state?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          buyer_id: string
          buyer_name: string | null
          created_at: string
          id: string
          last_message_at: string
          listing_id: string
          seller_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          buyer_id?: string
          buyer_name?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          listing_id: string
          seller_id: string
          status?: string
        }
        Update: {
          buyer_id?: string
          buyer_name?: string | null
          created_at?: string
          id?: string
          last_message_at?: string
          listing_id?: string
          seller_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_centers: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_demo: boolean
          name: string
          notes: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          name: string
          notes?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_demo?: boolean
          name?: string
          notes?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cost_centers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crops: {
        Row: {
          color: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          organization_id: string | null
          sack_weight_kg: number | null
          slug: string | null
          updated_at: string
          updated_by: string | null
          yield_unit: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          organization_id?: string | null
          sack_weight_kg?: number | null
          slug?: string | null
          updated_at?: string
          updated_by?: string | null
          yield_unit?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          organization_id?: string | null
          sack_weight_kg?: number | null
          slug?: string | null
          updated_at?: string
          updated_by?: string | null
          yield_unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "crops_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          activity_id: string | null
          archived_at: string | null
          created_at: string
          created_by: string | null
          doc_type: string
          equipment_id: string | null
          expires_at: string | null
          farm_id: string | null
          field_id: string | null
          id: string
          is_demo: boolean
          issue_date: string | null
          mime_type: string
          name: string
          notes: string | null
          organization_id: string
          responsible: string | null
          season_id: string | null
          size_bytes: number
          storage_path: string
          tags: string[]
          transaction_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          doc_type?: string
          equipment_id?: string | null
          expires_at?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          issue_date?: string | null
          mime_type: string
          name: string
          notes?: string | null
          organization_id: string
          responsible?: string | null
          season_id?: string | null
          size_bytes: number
          storage_path: string
          tags?: string[]
          transaction_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activity_id?: string | null
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          doc_type?: string
          equipment_id?: string | null
          expires_at?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          issue_date?: string | null
          mime_type?: string
          name?: string
          notes?: string | null
          organization_id?: string
          responsible?: string | null
          season_id?: string | null
          size_bytes?: number
          storage_path?: string
          tags?: string[]
          transaction_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "documents_organization_id_equipment_id_fkey"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "documents_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "documents_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "documents_organization_id_transaction_id_fkey"
            columns: ["organization_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "documents_organization_id_transaction_id_fkey"
            columns: ["organization_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions_v"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      employees: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          email: string | null
          farm_id: string | null
          full_name: string
          hire_date: string | null
          hourly_cost: number | null
          id: string
          is_demo: boolean
          notes: string | null
          organization_id: string
          phone: string | null
          role_title: string | null
          status: string
          updated_at: string
          updated_by: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          farm_id?: string | null
          full_name: string
          hire_date?: string | null
          hourly_cost?: number | null
          id?: string
          is_demo?: boolean
          notes?: string | null
          organization_id: string
          phone?: string | null
          role_title?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          farm_id?: string | null
          full_name?: string
          hire_date?: string | null
          hourly_cost?: number | null
          id?: string
          is_demo?: boolean
          notes?: string | null
          organization_id?: string
          phone?: string | null
          role_title?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "employees_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment: {
        Row: {
          acquisition_date: string | null
          acquisition_value: number | null
          archived_at: string | null
          brand: string | null
          created_at: string
          created_by: string | null
          farm_id: string | null
          fuel_type: string | null
          hour_meter: number
          id: string
          identifier: string | null
          is_demo: boolean
          kind: string
          last_maintenance_date: string | null
          last_maintenance_hours: number | null
          maintenance_interval_days: number | null
          maintenance_interval_hours: number | null
          model: string | null
          name: string
          notes: string | null
          odometer_km: number
          organization_id: string
          plate: string | null
          residual_value: number | null
          serial_number: string | null
          status: string
          updated_at: string
          updated_by: string | null
          useful_life_hours: number | null
          useful_life_years: number | null
          year: number | null
        }
        ComputedFields: never
        Insert: {
          acquisition_date?: string | null
          acquisition_value?: number | null
          archived_at?: string | null
          brand?: string | null
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          fuel_type?: string | null
          hour_meter?: number
          id?: string
          identifier?: string | null
          is_demo?: boolean
          kind: string
          last_maintenance_date?: string | null
          last_maintenance_hours?: number | null
          maintenance_interval_days?: number | null
          maintenance_interval_hours?: number | null
          model?: string | null
          name: string
          notes?: string | null
          odometer_km?: number
          organization_id: string
          plate?: string | null
          residual_value?: number | null
          serial_number?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          useful_life_hours?: number | null
          useful_life_years?: number | null
          year?: number | null
        }
        Update: {
          acquisition_date?: string | null
          acquisition_value?: number | null
          archived_at?: string | null
          brand?: string | null
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          fuel_type?: string | null
          hour_meter?: number
          id?: string
          identifier?: string | null
          is_demo?: boolean
          kind?: string
          last_maintenance_date?: string | null
          last_maintenance_hours?: number | null
          maintenance_interval_days?: number | null
          maintenance_interval_hours?: number | null
          model?: string | null
          name?: string
          notes?: string | null
          odometer_km?: number
          organization_id?: string
          plate?: string | null
          residual_value?: number | null
          serial_number?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          useful_life_hours?: number | null
          useful_life_years?: number | null
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "equipment_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "equipment_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      equipment_usage: {
        Row: {
          activity_id: string | null
          created_at: string
          created_by: string | null
          equipment_id: string
          farm_id: string | null
          field_id: string | null
          fuel_cost: number | null
          fuel_item_id: string | null
          fuel_liters: number | null
          hour_meter_end: number | null
          hours: number | null
          id: string
          is_demo: boolean
          km: number | null
          notes: string | null
          operator_employee_id: string | null
          organization_id: string
          season_id: string | null
          stock_movement_id: string | null
          updated_at: string
          updated_by: string | null
          usage_date: string
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          created_at?: string
          created_by?: string | null
          equipment_id: string
          farm_id?: string | null
          field_id?: string | null
          fuel_cost?: number | null
          fuel_item_id?: string | null
          fuel_liters?: number | null
          hour_meter_end?: number | null
          hours?: number | null
          id?: string
          is_demo?: boolean
          km?: number | null
          notes?: string | null
          operator_employee_id?: string | null
          organization_id: string
          season_id?: string | null
          stock_movement_id?: string | null
          updated_at?: string
          updated_by?: string | null
          usage_date: string
        }
        Update: {
          activity_id?: string | null
          created_at?: string
          created_by?: string | null
          equipment_id?: string
          farm_id?: string | null
          field_id?: string | null
          fuel_cost?: number | null
          fuel_item_id?: string | null
          fuel_liters?: number | null
          hour_meter_end?: number | null
          hours?: number | null
          id?: string
          is_demo?: boolean
          km?: number | null
          notes?: string | null
          operator_employee_id?: string | null
          organization_id?: string
          season_id?: string | null
          stock_movement_id?: string | null
          updated_at?: string
          updated_by?: string | null
          usage_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "equipment_usage_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "equipment_usage_organization_id_equipment_id_fkey"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "equipment_usage_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "equipment_usage_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "equipment_usage_organization_id_fuel_item_id_fkey"
            columns: ["organization_id", "fuel_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "equipment_usage_organization_id_fuel_item_id_fkey"
            columns: ["organization_id", "fuel_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "equipment_usage_organization_id_operator_employee_id_fkey"
            columns: ["organization_id", "operator_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "equipment_usage_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "equipment_usage_stock_movement_id_fkey"
            columns: ["stock_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      farms: {
        Row: {
          address: string | null
          archived_at: string | null
          boundary: unknown
          boundary_area_ha: number | null
          boundary_geojson: Json | null
          boundary_perimeter_m: number | null
          car_code: string | null
          city: string | null
          code: string | null
          created_at: string
          created_by: string | null
          id: string
          incra_code: string | null
          is_demo: boolean
          latitude: number | null
          legal_reserve_ha: number | null
          longitude: number | null
          name: string
          notes: string | null
          organization_id: string
          owner_name: string | null
          preservation_area_ha: number | null
          productive_area_ha: number | null
          state: string | null
          tenure_type: string | null
          total_area_ha: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived_at?: string | null
          boundary?: unknown
          boundary_area_ha?: number | null
          boundary_geojson?: Json | null
          boundary_perimeter_m?: number | null
          car_code?: string | null
          city?: string | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          incra_code?: string | null
          is_demo?: boolean
          latitude?: number | null
          legal_reserve_ha?: number | null
          longitude?: number | null
          name: string
          notes?: string | null
          organization_id: string
          owner_name?: string | null
          preservation_area_ha?: number | null
          productive_area_ha?: number | null
          state?: string | null
          tenure_type?: string | null
          total_area_ha?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          boundary?: unknown
          boundary_area_ha?: number | null
          boundary_geojson?: Json | null
          boundary_perimeter_m?: number | null
          car_code?: string | null
          city?: string | null
          code?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          incra_code?: string | null
          is_demo?: boolean
          latitude?: number | null
          legal_reserve_ha?: number | null
          longitude?: number | null
          name?: string
          notes?: string | null
          organization_id?: string
          owner_name?: string | null
          preservation_area_ha?: number | null
          productive_area_ha?: number | null
          state?: string | null
          tenure_type?: string | null
          total_area_ha?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "farms_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      fields: {
        Row: {
          archived_at: string | null
          area_ha: number | null
          code: string | null
          color: string | null
          created_at: string
          created_by: string | null
          farm_id: string
          geojson: Json | null
          geom: unknown
          id: string
          irrigation: string
          is_demo: boolean
          manual_area_ha: number | null
          name: string
          notes: string | null
          organization_id: string
          perimeter_m: number | null
          relief: string | null
          soil_type: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          area_ha?: number | null
          code?: string | null
          color?: string | null
          created_at?: string
          created_by?: string | null
          farm_id: string
          geojson?: Json | null
          geom?: unknown
          id?: string
          irrigation?: string
          is_demo?: boolean
          manual_area_ha?: number | null
          name: string
          notes?: string | null
          organization_id: string
          perimeter_m?: number | null
          relief?: string | null
          soil_type?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          area_ha?: number | null
          code?: string | null
          color?: string | null
          created_at?: string
          created_by?: string | null
          farm_id?: string
          geojson?: Json | null
          geom?: unknown
          id?: string
          irrigation?: string
          is_demo?: boolean
          manual_area_ha?: number | null
          name?: string
          notes?: string | null
          organization_id?: string
          perimeter_m?: number | null
          relief?: string | null
          soil_type?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fields_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "fields_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_accounts: {
        Row: {
          agency: string | null
          archived_at: string | null
          bank: string | null
          bank_balance: number | null
          bank_balance_at: string | null
          bank_balance_source: string | null
          connection_id: string | null
          created_at: string
          created_by: string | null
          id: string
          initial_balance: number
          is_demo: boolean
          kind: string
          name: string
          number_masked: string | null
          organization_id: string
          provider_account_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          agency?: string | null
          archived_at?: string | null
          bank?: string | null
          bank_balance?: number | null
          bank_balance_at?: string | null
          bank_balance_source?: string | null
          connection_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          initial_balance?: number
          is_demo?: boolean
          kind?: string
          name: string
          number_masked?: string | null
          organization_id: string
          provider_account_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          agency?: string | null
          archived_at?: string | null
          bank?: string | null
          bank_balance?: number | null
          bank_balance_at?: string | null
          bank_balance_source?: string | null
          connection_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          initial_balance?: number
          is_demo?: boolean
          kind?: string
          name?: string
          number_masked?: string | null
          organization_id?: string
          provider_account_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "financial_accounts_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "bank_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_accounts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_categories: {
        Row: {
          created_at: string
          id: string
          kind: string
          name: string
          organization_id: string | null
          slug: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          name: string
          organization_id?: string | null
          slug?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          name?: string
          organization_id?: string | null
          slug?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "financial_categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_emitters: {
        Row: {
          archived_at: string | null
          caepf: string | null
          certificate_expires_at: string | null
          certificate_status: string
          created_at: string
          created_by: string | null
          document: string
          environment: string
          farm_id: string | null
          homologated_at: string | null
          id: string
          is_demo: boolean
          legal_name: string
          notes: string | null
          organization_id: string
          series: string
          state_registration: string | null
          tax_regime: string
          uf: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          caepf?: string | null
          certificate_expires_at?: string | null
          certificate_status?: string
          created_at?: string
          created_by?: string | null
          document: string
          environment?: string
          farm_id?: string | null
          homologated_at?: string | null
          id?: string
          is_demo?: boolean
          legal_name: string
          notes?: string | null
          organization_id: string
          series?: string
          state_registration?: string | null
          tax_regime?: string
          uf: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          caepf?: string | null
          certificate_expires_at?: string | null
          certificate_status?: string
          created_at?: string
          created_by?: string | null
          document?: string
          environment?: string
          farm_id?: string | null
          homologated_at?: string | null
          id?: string
          is_demo?: boolean
          legal_name?: string
          notes?: string | null
          organization_id?: string
          series?: string
          state_registration?: string | null
          tax_regime?: string
          uf?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_emitters_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "fiscal_emitters_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      geocode_cache: {
        Row: {
          fetched_at: string
          provider: string
          query_norm: string
          results: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          fetched_at?: string
          provider: string
          query_norm: string
          results: NonNullable<Json>
        }
        Update: {
          fetched_at?: string
          provider?: string
          query_norm?: string
          results?: NonNullable<Json>
        }
        Relationships: []
      }
      geometry_history: {
        Row: {
          area_ha: number | null
          changed_at: string
          changed_by: string | null
          entity_id: string
          entity_type: string
          farm_id: string
          geojson: Json | null
          id: number
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          area_ha?: number | null
          changed_at?: string
          changed_by?: string | null
          entity_id: string
          entity_type: string
          farm_id: string
          geojson?: Json | null
          id?: never
          organization_id: string
        }
        Update: {
          area_ha?: number | null
          changed_at?: string
          changed_by?: string | null
          entity_id?: string
          entity_type?: string
          farm_id?: string
          geojson?: Json | null
          id?: never
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "geometry_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      harvest_records: {
        Row: {
          created_at: string
          created_by: string | null
          destination: string | null
          employee_id: string | null
          farm_id: string
          field_id: string
          harvest_date: string
          id: string
          impurity_pct: number | null
          is_demo: boolean
          location_id: string | null
          losses_kg: number | null
          moisture_pct: number | null
          notes: string | null
          organization_id: string
          quality: string | null
          quantity: number
          quantity_kg: number | null
          season_id: string
          stock_movement_id: string | null
          ticket: string | null
          to_stock: boolean
          unit: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          destination?: string | null
          employee_id?: string | null
          farm_id: string
          field_id: string
          harvest_date: string
          id?: string
          impurity_pct?: number | null
          is_demo?: boolean
          location_id?: string | null
          losses_kg?: number | null
          moisture_pct?: number | null
          notes?: string | null
          organization_id: string
          quality?: string | null
          quantity: number
          quantity_kg?: number | null
          season_id: string
          stock_movement_id?: string | null
          ticket?: string | null
          to_stock?: boolean
          unit: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          destination?: string | null
          employee_id?: string | null
          farm_id?: string
          field_id?: string
          harvest_date?: string
          id?: string
          impurity_pct?: number | null
          is_demo?: boolean
          location_id?: string | null
          losses_kg?: number | null
          moisture_pct?: number | null
          notes?: string | null
          organization_id?: string
          quality?: string | null
          quantity?: number
          quantity_kg?: number | null
          season_id?: string
          stock_movement_id?: string | null
          ticket?: string | null
          to_stock?: boolean
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "harvest_records_organization_id_employee_id_fkey"
            columns: ["organization_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "harvest_records_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "harvest_records_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "harvest_records_organization_id_location_id_fkey"
            columns: ["organization_id", "location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "harvest_records_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "harvest_records_stock_movement_id_fkey"
            columns: ["stock_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      import_jobs: {
        Row: {
          created: number
          created_at: string
          created_by: string | null
          duplicated: number
          entity: string
          failed: number
          farm_id: string | null
          file_name: string | null
          id: string
          organization_id: string
          source: string
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created?: number
          created_at?: string
          created_by?: string | null
          duplicated?: number
          entity: string
          failed?: number
          farm_id?: string | null
          file_name?: string | null
          id?: string
          organization_id: string
          source: string
          total?: number
          updated_at?: string
        }
        Update: {
          created?: number
          created_at?: string
          created_by?: string | null
          duplicated?: number
          entity?: string
          failed?: number
          farm_id?: string | null
          file_name?: string | null
          id?: string
          organization_id?: string
          source?: string
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_jobs_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "import_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      import_links: {
        Row: {
          created_at: string
          entity: string
          external_id: string
          organization_id: string
          record_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity: string
          external_id: string
          organization_id: string
          record_id: string
          source: string
        }
        Update: {
          created_at?: string
          entity?: string
          external_id?: string
          organization_id?: string
          record_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_links_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      import_rows: {
        Row: {
          external_id: string | null
          id: number
          job_id: string
          label: string | null
          message: string | null
          organization_id: string
          record_id: string | null
          row_no: number
          status: string
        }
        ComputedFields: never
        Insert: {
          external_id?: string | null
          id?: never
          job_id: string
          label?: string | null
          message?: string | null
          organization_id: string
          record_id?: string | null
          row_no: number
          status: string
        }
        Update: {
          external_id?: string | null
          id?: never
          job_id?: string
          label?: string | null
          message?: string | null
          organization_id?: string
          record_id?: string | null
          row_no?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_rows_organization_id_job_id_fkey"
            columns: ["organization_id", "job_id"]
            isOneToOne: false
            referencedRelation: "import_jobs"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      integration_logs: {
        Row: {
          at: string
          duration_ms: number | null
          endpoint: string | null
          error: string | null
          http_status: number | null
          id: number
          provider: string
          status: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          duration_ms?: number | null
          endpoint?: string | null
          error?: string | null
          http_status?: number | null
          id?: never
          provider: string
          status: string
        }
        Update: {
          at?: string
          duration_ms?: number | null
          endpoint?: string | null
          error?: string | null
          http_status?: number | null
          id?: never
          provider?: string
          status?: string
        }
        Relationships: []
      }
      inventory_items: {
        Row: {
          active_ingredient: string | null
          archived_at: string | null
          average_cost: number
          category: string
          created_at: string
          created_by: string | null
          crop_id: string | null
          current_quantity: number
          farm_id: string | null
          id: string
          is_demo: boolean
          location_id: string | null
          min_quantity: number | null
          name: string
          notes: string | null
          organization_id: string
          registration_number: string | null
          supplier_id: string | null
          unit: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active_ingredient?: string | null
          archived_at?: string | null
          average_cost?: number
          category: string
          created_at?: string
          created_by?: string | null
          crop_id?: string | null
          current_quantity?: number
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          location_id?: string | null
          min_quantity?: number | null
          name: string
          notes?: string | null
          organization_id: string
          registration_number?: string | null
          supplier_id?: string | null
          unit: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active_ingredient?: string | null
          archived_at?: string | null
          average_cost?: number
          category?: string
          created_at?: string
          created_by?: string | null
          crop_id?: string | null
          current_quantity?: number
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          location_id?: string | null
          min_quantity?: number | null
          name?: string
          notes?: string | null
          organization_id?: string
          registration_number?: string | null
          supplier_id?: string | null
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_items_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inventory_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_organization_id_location_id_fkey"
            columns: ["organization_id", "location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inventory_items_organization_id_supplier_id_fkey"
            columns: ["organization_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      inventory_locations: {
        Row: {
          created_at: string
          created_by: string | null
          farm_id: string | null
          id: string
          is_demo: boolean
          name: string
          notes: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          name: string
          notes?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          name?: string
          notes?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_locations_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inventory_locations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          accepted_at: string | null
          all_farms: boolean
          created_at: string
          created_by: string | null
          email: string
          expires_at: string
          farm_ids: string[]
          id: string
          invited_by: string | null
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          all_farms?: boolean
          created_at?: string
          created_by?: string | null
          email: string
          expires_at?: string
          farm_ids?: string[]
          id?: string
          invited_by?: string | null
          organization_id: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          token?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          all_farms?: boolean
          created_at?: string
          created_by?: string | null
          email?: string
          expires_at?: string
          farm_ids?: string[]
          id?: string
          invited_by?: string | null
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          token?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_charges: {
        Row: {
          amount: number | null
          barcode: string | null
          beneficiary_document: string | null
          beneficiary_name: string | null
          created_at: string
          created_by: string | null
          digitable_line: string | null
          document_id: string | null
          due_date: string | null
          id: string
          invoice_id: string | null
          kind: string
          organization_id: string
          pix_key: string | null
          pix_payload: string | null
          transaction_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          barcode?: string | null
          beneficiary_document?: string | null
          beneficiary_name?: string | null
          created_at?: string
          created_by?: string | null
          digitable_line?: string | null
          document_id?: string | null
          due_date?: string | null
          id?: string
          invoice_id?: string | null
          kind: string
          organization_id: string
          pix_key?: string | null
          pix_payload?: string | null
          transaction_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          amount?: number | null
          barcode?: string | null
          beneficiary_document?: string | null
          beneficiary_name?: string | null
          created_at?: string
          created_by?: string | null
          digitable_line?: string | null
          document_id?: string | null
          due_date?: string | null
          id?: string
          invoice_id?: string | null
          kind?: string
          organization_id?: string
          pix_key?: string | null
          pix_payload?: string | null
          transaction_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_charges_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_charges_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_charges_organization_id_invoice_id_fkey"
            columns: ["organization_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoice_charges_organization_id_transaction_id_fkey"
            columns: ["organization_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoice_charges_organization_id_transaction_id_fkey"
            columns: ["organization_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions_v"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      invoice_events: {
        Row: {
          actor: string | null
          at: string
          code: string | null
          id: number
          invoice_id: string
          message: string | null
          organization_id: string
          origin: string
          protocol: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          at?: string
          code?: string | null
          id?: never
          invoice_id: string
          message?: string | null
          organization_id: string
          origin?: string
          protocol?: string | null
          type: string
        }
        Update: {
          actor?: string | null
          at?: string
          code?: string | null
          id?: never
          invoice_id?: string
          message?: string | null
          organization_id?: string
          origin?: string
          protocol?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoice_events_organization_id_invoice_id_fkey"
            columns: ["organization_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          cfop: string | null
          code: string | null
          description: string
          id: string
          invoice_id: string
          item_id: string | null
          ncm: string | null
          organization_id: string
          position: number
          quantity: number | null
          stock_movement_id: string | null
          taxes: NonNullable<Json>
          total: number
          unit: string | null
          unit_price: number | null
        }
        ComputedFields: never
        Insert: {
          cfop?: string | null
          code?: string | null
          description: string
          id?: string
          invoice_id: string
          item_id?: string | null
          ncm?: string | null
          organization_id: string
          position: number
          quantity?: number | null
          stock_movement_id?: string | null
          taxes?: NonNullable<Json>
          total?: number
          unit?: string | null
          unit_price?: number | null
        }
        Update: {
          cfop?: string | null
          code?: string | null
          description?: string
          id?: string
          invoice_id?: string
          item_id?: string | null
          ncm?: string | null
          organization_id?: string
          position?: number
          quantity?: number | null
          stock_movement_id?: string | null
          taxes?: NonNullable<Json>
          total?: number
          unit?: string | null
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_organization_id_invoice_id_fkey"
            columns: ["organization_id", "invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoice_items_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoice_items_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoice_items_stock_movement_id_fkey"
            columns: ["stock_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          access_key: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          direction: string
          discount: number | null
          document_id: string | null
          farm_id: string | null
          field_id: string | null
          file_hash: string | null
          freight: number | null
          id: string
          is_demo: boolean
          issue_date: string
          issuer_document: string | null
          issuer_name: string | null
          model: string
          notes: string | null
          number: string
          operation: string | null
          organization_id: string
          payment_terms: string | null
          products_total: number | null
          purchase_order_id: string | null
          recipient_document: string | null
          recipient_name: string | null
          season_id: string | null
          sefaz_at: string | null
          sefaz_protocol: string | null
          sefaz_status: string
          series: string | null
          source: string
          status: string
          taxes: NonNullable<Json>
          total: number
          transport: Json | null
          updated_at: string
          updated_by: string | null
          xml_document_id: string | null
        }
        ComputedFields: never
        Insert: {
          access_key?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          direction: string
          discount?: number | null
          document_id?: string | null
          farm_id?: string | null
          field_id?: string | null
          file_hash?: string | null
          freight?: number | null
          id?: string
          is_demo?: boolean
          issue_date: string
          issuer_document?: string | null
          issuer_name?: string | null
          model?: string
          notes?: string | null
          number: string
          operation?: string | null
          organization_id: string
          payment_terms?: string | null
          products_total?: number | null
          purchase_order_id?: string | null
          recipient_document?: string | null
          recipient_name?: string | null
          season_id?: string | null
          sefaz_at?: string | null
          sefaz_protocol?: string | null
          sefaz_status?: string
          series?: string | null
          source: string
          status?: string
          taxes?: NonNullable<Json>
          total: number
          transport?: Json | null
          updated_at?: string
          updated_by?: string | null
          xml_document_id?: string | null
        }
        Update: {
          access_key?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          direction?: string
          discount?: number | null
          document_id?: string | null
          farm_id?: string | null
          field_id?: string | null
          file_hash?: string | null
          freight?: number | null
          id?: string
          is_demo?: boolean
          issue_date?: string
          issuer_document?: string | null
          issuer_name?: string | null
          model?: string
          notes?: string | null
          number?: string
          operation?: string | null
          organization_id?: string
          payment_terms?: string | null
          products_total?: number | null
          purchase_order_id?: string | null
          recipient_document?: string | null
          recipient_name?: string | null
          season_id?: string | null
          sefaz_at?: string | null
          sefaz_protocol?: string | null
          sefaz_status?: string
          series?: string | null
          source?: string
          status?: string
          taxes?: NonNullable<Json>
          total?: number
          transport?: Json | null
          updated_at?: string
          updated_by?: string | null
          xml_document_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_organization_id_contact_id_fkey"
            columns: ["organization_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoices_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoices_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_organization_id_purchase_order_id_fkey"
            columns: ["organization_id", "purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoices_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "invoices_xml_document_id_fkey"
            columns: ["xml_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_favorites: {
        Row: {
          created_at: string
          listing_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          listing_id: string
          user_id?: string
        }
        Update: {
          created_at?: string
          listing_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_favorites_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_media: {
        Row: {
          created_at: string
          id: string
          listing_id: string
          position: number
          seller_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          listing_id: string
          position?: number
          seller_id?: string
          storage_path: string
        }
        Update: {
          created_at?: string
          id?: string
          listing_id?: string
          position?: number
          seller_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_media_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          listing_id: string
          reason: string
          reporter_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          listing_id: string
          reason: string
          reporter_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          listing_id?: string
          reason?: string
          reporter_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_reports_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listings: {
        Row: {
          attributes: NonNullable<Json>
          brand: string | null
          category_id: string
          city: string
          condition: string
          contact_phone: string | null
          created_at: string
          currency: string
          description: string
          expires_at: string | null
          hours_used: number | null
          id: string
          is_demo: boolean
          model: string | null
          moderation_note: string | null
          moderation_status: string
          negotiable: boolean
          organization_id: string | null
          price: number | null
          price_unit: string | null
          published_at: string | null
          quantity: number | null
          search_vector: unknown
          seller_id: string
          seller_name: string
          show_phone: boolean
          state: string
          status: string
          title: string
          unit: string | null
          updated_at: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          attributes?: NonNullable<Json>
          brand?: string | null
          category_id: string
          city: string
          condition?: string
          contact_phone?: string | null
          created_at?: string
          currency?: string
          description: string
          expires_at?: string | null
          hours_used?: number | null
          id?: string
          is_demo?: boolean
          model?: string | null
          moderation_note?: string | null
          moderation_status?: string
          negotiable?: boolean
          organization_id?: string | null
          price?: number | null
          price_unit?: string | null
          published_at?: string | null
          quantity?: number | null
          search_vector?: never
          seller_id?: string
          seller_name: string
          show_phone?: boolean
          state: string
          status?: string
          title: string
          unit?: string | null
          updated_at?: string
          year?: number | null
        }
        Update: {
          attributes?: NonNullable<Json>
          brand?: string | null
          category_id?: string
          city?: string
          condition?: string
          contact_phone?: string | null
          created_at?: string
          currency?: string
          description?: string
          expires_at?: string | null
          hours_used?: number | null
          id?: string
          is_demo?: boolean
          model?: string | null
          moderation_note?: string | null
          moderation_status?: string
          negotiable?: boolean
          organization_id?: string | null
          price?: number | null
          price_unit?: string | null
          published_at?: string | null
          quantity?: number | null
          search_vector?: never
          seller_id?: string
          seller_name?: string
          show_phone?: boolean
          state?: string
          status?: string
          title?: string
          unit?: string | null
          updated_at?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "listings_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "marketplace_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      loans: {
        Row: {
          account_id: string | null
          amortization: string
          archived_at: string | null
          contract_date: string
          created_at: string
          created_by: string | null
          farm_id: string | null
          first_due: string
          id: string
          installments: number
          is_demo: boolean
          kind: string
          lender: string
          notes: string | null
          organization_id: string
          principal: number
          rate_month_pct: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amortization?: string
          archived_at?: string | null
          contract_date?: string
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          first_due: string
          id?: string
          installments: number
          is_demo?: boolean
          kind?: string
          lender: string
          notes?: string | null
          organization_id: string
          principal: number
          rate_month_pct?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_id?: string | null
          amortization?: string
          archived_at?: string | null
          contract_date?: string
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          first_due?: string
          id?: string
          installments?: number
          is_demo?: boolean
          kind?: string
          lender?: string
          notes?: string | null
          organization_id?: string
          principal?: number
          rate_month_pct?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "loans_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "loans_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_plans: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          equipment_id: string
          every_days: number | null
          every_hours: number | null
          every_km: number | null
          farm_id: string | null
          id: string
          is_demo: boolean
          item: string
          last_done_date: string | null
          last_done_hours: number | null
          last_done_km: number | null
          notes: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          equipment_id: string
          every_days?: number | null
          every_hours?: number | null
          every_km?: number | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          item: string
          last_done_date?: string | null
          last_done_hours?: number | null
          last_done_km?: number | null
          notes?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          equipment_id?: string
          every_days?: number | null
          every_hours?: number | null
          every_km?: number | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          item?: string
          last_done_date?: string | null
          last_done_hours?: number | null
          last_done_km?: number | null
          notes?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_plans_organization_id_equipment_id_fkey"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "maintenance_plans_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_records: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          equipment_id: string
          farm_id: string | null
          hour_meter: number | null
          id: string
          is_demo: boolean
          kind: string
          labor_cost: number
          notes: string | null
          odometer_km: number | null
          organization_id: string
          parts_cost: number
          performed_date: string | null
          plan_id: string | null
          provider: string | null
          scheduled_date: string | null
          status: string
          total_cost: number | null
          transaction_id: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description: string
          equipment_id: string
          farm_id?: string | null
          hour_meter?: number | null
          id?: string
          is_demo?: boolean
          kind: string
          labor_cost?: number
          notes?: string | null
          odometer_km?: number | null
          organization_id: string
          parts_cost?: number
          performed_date?: string | null
          plan_id?: string | null
          provider?: string | null
          scheduled_date?: string | null
          status?: string
          total_cost?: never
          transaction_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          equipment_id?: string
          farm_id?: string | null
          hour_meter?: number | null
          id?: string
          is_demo?: boolean
          kind?: string
          labor_cost?: number
          notes?: string | null
          odometer_km?: number | null
          organization_id?: string
          parts_cost?: number
          performed_date?: string | null
          plan_id?: string | null
          provider?: string | null
          scheduled_date?: string | null
          status?: string
          total_cost?: never
          transaction_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_records_organization_id_equipment_id_fkey"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "maintenance_records_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_records_plan_fk"
            columns: ["organization_id", "plan_id"]
            isOneToOne: false
            referencedRelation: "maintenance_plans"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "maintenance_records_plan_fk"
            columns: ["organization_id", "plan_id"]
            isOneToOne: false
            referencedRelation: "maintenance_plans_v"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      market_instruments: {
        Row: {
          currency: string
          description: string | null
          id: string
          kind: string
          name: string
          provider: string | null
          provider_series: string | null
          sort: number
          unit: string
        }
        ComputedFields: never
        Insert: {
          currency?: string
          description?: string | null
          id: string
          kind: string
          name: string
          provider?: string | null
          provider_series?: string | null
          sort?: number
          unit: string
        }
        Update: {
          currency?: string
          description?: string | null
          id?: string
          kind?: string
          name?: string
          provider?: string | null
          provider_series?: string | null
          sort?: number
          unit?: string
        }
        Relationships: []
      }
      market_quotes: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          fetched_at: string
          id: string
          instrument_id: string
          is_demo: boolean
          notes: string | null
          observed_at: string
          organization_id: string | null
          payload: Json | null
          region: string
          source: string
          source_url: string | null
          status: string
          unit: string
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          currency?: string
          fetched_at?: string
          id?: string
          instrument_id: string
          is_demo?: boolean
          notes?: string | null
          observed_at: string
          organization_id?: string | null
          payload?: Json | null
          region?: string
          source: string
          source_url?: string | null
          status: string
          unit: string
          value: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          fetched_at?: string
          id?: string
          instrument_id?: string
          is_demo?: boolean
          notes?: string | null
          observed_at?: string
          organization_id?: string | null
          payload?: Json | null
          region?: string
          source?: string
          source_url?: string | null
          status?: string
          unit?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "market_quotes_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "market_instruments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_quotes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      market_sync_state: {
        Row: {
          error: string | null
          job: string
          last_ok_at: string | null
          last_try_at: string | null
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          job: string
          last_ok_at?: string | null
          last_try_at?: string | null
        }
        Update: {
          error?: string | null
          job?: string
          last_ok_at?: string | null
          last_try_at?: string | null
        }
        Relationships: []
      }
      marketplace_categories: {
        Row: {
          id: string
          name: string
          parent_id: string | null
          restricted_note: string | null
          sort: number
        }
        ComputedFields: never
        Insert: {
          id: string
          name: string
          parent_id?: string | null
          restricted_note?: string | null
          sort?: number
        }
        Update: {
          id?: string
          name?: string
          parent_id?: string | null
          restricted_note?: string | null
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "marketplace_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_farms: {
        Row: {
          created_at: string
          farm_id: string
          membership_id: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          farm_id: string
          membership_id: string
          organization_id: string
        }
        Update: {
          created_at?: string
          farm_id?: string
          membership_id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "membership_farms_farm_fk"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "membership_farms_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membership_farms_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          all_farms: boolean
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          all_farms?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          all_farms?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          kind: string
          offer_amount: number | null
          offer_status: string | null
          read_at: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          kind?: string
          offer_amount?: number | null
          offer_status?: string | null
          read_at?: string | null
          sender_id?: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          kind?: string
          offer_amount?: number | null
          offer_status?: string | null
          read_at?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          category: string
          email: boolean
          in_app: boolean
          min_priority: string
          quiet_end: string | null
          quiet_start: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          email?: boolean
          in_app?: boolean
          min_priority?: string
          quiet_end?: string | null
          quiet_start?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          category?: string
          email?: boolean
          in_app?: boolean
          min_priority?: string
          quiet_end?: string | null
          quiet_start?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          archived_at: string | null
          body: string | null
          category: string
          created_at: string
          dedup_key: string
          id: string
          link: string | null
          organization_id: string | null
          priority: string
          read_at: string | null
          source: string | null
          title: string
          user_id: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          body?: string | null
          category: string
          created_at?: string
          dedup_key: string
          id?: string
          link?: string | null
          organization_id?: string | null
          priority?: string
          read_at?: string | null
          source?: string | null
          title: string
          user_id: string
          valid_until?: string | null
        }
        Update: {
          archived_at?: string | null
          body?: string | null
          category?: string
          created_at?: string
          dedup_key?: string
          id?: string
          link?: string | null
          organization_id?: string | null
          priority?: string
          read_at?: string | null
          source?: string | null
          title?: string
          user_id?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          city: string | null
          created_at: string
          created_by: string | null
          enabled_modules: string[]
          id: string
          legal_document: string | null
          main_crop: string | null
          name: string
          plan: string
          state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          created_at?: string
          created_by?: string | null
          enabled_modules?: string[]
          id?: string
          legal_document?: string | null
          main_crop?: string | null
          name: string
          plan?: string
          state?: string | null
          updated_at?: string
        }
        Update: {
          city?: string | null
          created_at?: string
          created_by?: string | null
          enabled_modules?: string[]
          id?: string
          legal_document?: string | null
          main_crop?: string | null
          name?: string
          plan?: string
          state?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      payment_events: {
        Row: {
          actor: string | null
          actor_role: Database["public"]["Enums"]["app_role"] | null
          at: string
          id: number
          note: string | null
          organization_id: string
          origin: string
          payment_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          actor_role?: Database["public"]["Enums"]["app_role"] | null
          at?: string
          id?: never
          note?: string | null
          organization_id: string
          origin?: string
          payment_id: string
          status: string
        }
        Update: {
          actor?: string | null
          actor_role?: Database["public"]["Enums"]["app_role"] | null
          at?: string
          id?: never
          note?: string | null
          organization_id?: string
          origin?: string
          payment_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_events_organization_id_payment_id_fkey"
            columns: ["organization_id", "payment_id"]
            isOneToOne: false
            referencedRelation: "payment_orders"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      payment_orders: {
        Row: {
          account_id: string | null
          amount: number
          bank_status: string
          charge_id: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          due_date: string
          environment: string
          error: string | null
          farm_id: string | null
          id: string
          idempotency_key: string
          is_demo: boolean
          method: string
          organization_id: string
          paid_at: string | null
          payment_url: string | null
          proof_document_id: string | null
          provider: string | null
          provider_payment_id: string | null
          provider_request_id: string | null
          provider_status: string | null
          requested_at: string
          requested_by: string | null
          status: string
          transaction_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          amount: number
          bank_status?: string
          charge_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          due_date: string
          environment?: string
          error?: string | null
          farm_id?: string | null
          id?: string
          idempotency_key?: string
          is_demo?: boolean
          method: string
          organization_id: string
          paid_at?: string | null
          payment_url?: string | null
          proof_document_id?: string | null
          provider?: string | null
          provider_payment_id?: string | null
          provider_request_id?: string | null
          provider_status?: string | null
          requested_at?: string
          requested_by?: string | null
          status?: string
          transaction_id: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          amount?: number
          bank_status?: string
          charge_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          due_date?: string
          environment?: string
          error?: string | null
          farm_id?: string | null
          id?: string
          idempotency_key?: string
          is_demo?: boolean
          method?: string
          organization_id?: string
          paid_at?: string | null
          payment_url?: string | null
          proof_document_id?: string | null
          provider?: string | null
          provider_payment_id?: string | null
          provider_request_id?: string | null
          provider_status?: string | null
          requested_at?: string
          requested_by?: string | null
          status?: string
          transaction_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_orders_charge_id_fkey"
            columns: ["charge_id"]
            isOneToOne: false
            referencedRelation: "invoice_charges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_orders_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "payment_orders_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "payment_orders_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "payment_orders_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_orders_organization_id_transaction_id_fkey"
            columns: ["organization_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "payment_orders_organization_id_transaction_id_fkey"
            columns: ["organization_id", "transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "payment_orders_proof_document_id_fkey"
            columns: ["proof_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      points_of_interest: {
        Row: {
          created_at: string
          created_by: string | null
          farm_id: string
          id: string
          is_demo: boolean
          kind: string
          latitude: number
          longitude: number
          name: string
          notes: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          farm_id: string
          id?: string
          is_demo?: boolean
          kind: string
          latitude: number
          longitude: number
          name: string
          notes?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          farm_id?: string
          id?: string
          is_demo?: boolean
          kind?: string
          latitude?: number
          longitude?: number
          name?: string
          notes?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "points_of_interest_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "points_of_interest_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      price_alert_events: {
        Row: {
          created_at: string
          direction: string
          id: string
          quote_id: string | null
          rule_id: string
          target_value: number
          user_id: string
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direction: string
          id?: string
          quote_id?: string | null
          rule_id: string
          target_value: number
          user_id: string
          value: number
        }
        Update: {
          created_at?: string
          direction?: string
          id?: string
          quote_id?: string | null
          rule_id?: string
          target_value?: number
          user_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "price_alert_events_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "market_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_alert_events_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "price_alert_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      price_alert_rules: {
        Row: {
          created_at: string
          created_by: string | null
          direction: string
          enabled: boolean
          id: string
          instrument_id: string
          is_demo: boolean
          last_triggered_at: string | null
          last_value: number | null
          notes: string | null
          organization_id: string
          region: string | null
          target_value: number
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          direction: string
          enabled?: boolean
          id?: string
          instrument_id: string
          is_demo?: boolean
          last_triggered_at?: string | null
          last_value?: number | null
          notes?: string | null
          organization_id: string
          region?: string | null
          target_value: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          direction?: string
          enabled?: boolean
          id?: string
          instrument_id?: string
          is_demo?: boolean
          last_triggered_at?: string | null
          last_value?: number | null
          notes?: string | null
          organization_id?: string
          region?: string | null
          target_value?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_alert_rules_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "market_instruments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_alert_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          last_organization_id: string | null
          onboarded_at: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          last_organization_id?: string | null
          onboarded_at?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          last_organization_id?: string | null
          onboarded_at?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_last_organization_id_fkey"
            columns: ["last_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_events: {
        Row: {
          action: string
          actor: string | null
          actor_role: Database["public"]["Enums"]["app_role"] | null
          amount: number | null
          at: string
          id: number
          note: string | null
          organization_id: string
          quote_id: string | null
          request_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          actor_role?: Database["public"]["Enums"]["app_role"] | null
          amount?: number | null
          at?: string
          id?: never
          note?: string | null
          organization_id: string
          quote_id?: string | null
          request_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          actor_role?: Database["public"]["Enums"]["app_role"] | null
          amount?: number | null
          at?: string
          id?: never
          note?: string | null
          organization_id?: string
          quote_id?: string | null
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_events_organization_id_request_id_fkey"
            columns: ["organization_id", "request_id"]
            isOneToOne: false
            referencedRelation: "purchase_requests"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      purchase_order_items: {
        Row: {
          description: string
          id: string
          item_id: string | null
          order_id: string
          organization_id: string
          position: number
          quantity: number
          received_quantity: number
          request_item_id: string | null
          unit: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          description: string
          id?: string
          item_id?: string | null
          order_id: string
          organization_id: string
          position?: number
          quantity: number
          received_quantity?: number
          request_item_id?: string | null
          unit: string
          unit_price: number
        }
        Update: {
          description?: string
          id?: string
          item_id?: string | null
          order_id?: string
          organization_id?: string
          position?: number
          quantity?: number
          received_quantity?: number
          request_item_id?: string | null
          unit?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_order_items_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_order_items_organization_id_order_id_fkey"
            columns: ["organization_id", "order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          discount: number
          expected_date: string | null
          farm_id: string | null
          field_id: string | null
          first_due_date: string | null
          freight: number
          id: string
          installments: number
          is_demo: boolean
          items_total: number
          notes: string | null
          number: number
          ordered_at: string
          organization_id: string
          payables_at: string | null
          payment_method: string | null
          payment_terms: string | null
          quote_id: string | null
          request_id: string
          season_id: string | null
          status: string
          supplier_id: string
          total: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          discount?: number
          expected_date?: string | null
          farm_id?: string | null
          field_id?: string | null
          first_due_date?: string | null
          freight?: number
          id?: string
          installments?: number
          is_demo?: boolean
          items_total: number
          notes?: string | null
          number: number
          ordered_at?: string
          organization_id: string
          payables_at?: string | null
          payment_method?: string | null
          payment_terms?: string | null
          quote_id?: string | null
          request_id: string
          season_id?: string | null
          status?: string
          supplier_id: string
          total: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          discount?: number
          expected_date?: string | null
          farm_id?: string | null
          field_id?: string | null
          first_due_date?: string | null
          freight?: number
          id?: string
          installments?: number
          is_demo?: boolean
          items_total?: number
          notes?: string | null
          number?: number
          ordered_at?: string
          organization_id?: string
          payables_at?: string | null
          payment_method?: string | null
          payment_terms?: string | null
          quote_id?: string | null
          request_id?: string
          season_id?: string | null
          status?: string
          supplier_id?: string
          total?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_orders_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_orders_organization_id_request_id_fkey"
            columns: ["organization_id", "request_id"]
            isOneToOne: false
            referencedRelation: "purchase_requests"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_orders_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_orders_organization_id_supplier_id_fkey"
            columns: ["organization_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      purchase_quote_items: {
        Row: {
          brand: string | null
          id: string
          organization_id: string
          quote_id: string
          request_item_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          id?: string
          organization_id: string
          quote_id: string
          request_item_id: string
          unit_price: number
        }
        Update: {
          brand?: string | null
          id?: string
          organization_id?: string
          quote_id?: string
          request_item_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_quote_items_organization_id_quote_id_fkey"
            columns: ["organization_id", "quote_id"]
            isOneToOne: false
            referencedRelation: "purchase_quotes"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_quote_items_organization_id_request_item_id_fkey"
            columns: ["organization_id", "request_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_request_items"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      purchase_quotes: {
        Row: {
          created_at: string
          created_by: string | null
          delivery_days: number | null
          discount: number
          document_id: string | null
          first_due_days: number
          freight: number
          id: string
          installments: number
          items_total: number
          notes: string | null
          organization_id: string
          payment_method: string | null
          payment_terms: string | null
          request_id: string
          supplier_id: string
          total: number
          updated_at: string
          updated_by: string | null
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delivery_days?: number | null
          discount?: number
          document_id?: string | null
          first_due_days?: number
          freight?: number
          id?: string
          installments?: number
          items_total?: number
          notes?: string | null
          organization_id: string
          payment_method?: string | null
          payment_terms?: string | null
          request_id: string
          supplier_id: string
          total?: number
          updated_at?: string
          updated_by?: string | null
          valid_until?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delivery_days?: number | null
          discount?: number
          document_id?: string | null
          first_due_days?: number
          freight?: number
          id?: string
          installments?: number
          items_total?: number
          notes?: string | null
          organization_id?: string
          payment_method?: string | null
          payment_terms?: string | null
          request_id?: string
          supplier_id?: string
          total?: number
          updated_at?: string
          updated_by?: string | null
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_quotes_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_quotes_organization_id_request_id_fkey"
            columns: ["organization_id", "request_id"]
            isOneToOne: false
            referencedRelation: "purchase_requests"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_quotes_organization_id_supplier_id_fkey"
            columns: ["organization_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      purchase_receipt_items: {
        Row: {
          expires_at: string | null
          id: string
          lot_code: string | null
          order_item_id: string
          organization_id: string
          quantity: number
          receipt_id: string
          stock_movement_id: string | null
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          id?: string
          lot_code?: string | null
          order_item_id: string
          organization_id: string
          quantity: number
          receipt_id: string
          stock_movement_id?: string | null
        }
        Update: {
          expires_at?: string | null
          id?: string
          lot_code?: string | null
          order_item_id?: string
          organization_id?: string
          quantity?: number
          receipt_id?: string
          stock_movement_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_receipt_items_organization_id_order_item_id_fkey"
            columns: ["organization_id", "order_item_id"]
            isOneToOne: false
            referencedRelation: "purchase_order_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_receipt_items_organization_id_receipt_id_fkey"
            columns: ["organization_id", "receipt_id"]
            isOneToOne: false
            referencedRelation: "purchase_receipts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_receipt_items_stock_movement_id_fkey"
            columns: ["stock_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_receipts: {
        Row: {
          created_at: string
          document_number: string | null
          id: string
          notes: string | null
          order_id: string
          organization_id: string
          received_at: string
          received_by: string | null
          request_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          document_number?: string | null
          id?: string
          notes?: string | null
          order_id: string
          organization_id: string
          received_at?: string
          received_by?: string | null
          request_key: string
        }
        Update: {
          created_at?: string
          document_number?: string | null
          id?: string
          notes?: string | null
          order_id?: string
          organization_id?: string
          received_at?: string
          received_by?: string | null
          request_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_receipts_organization_id_order_id_fkey"
            columns: ["organization_id", "order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      purchase_request_items: {
        Row: {
          description: string
          id: string
          item_id: string | null
          organization_id: string
          position: number
          quantity: number
          request_id: string
          unit: string
        }
        ComputedFields: never
        Insert: {
          description: string
          id?: string
          item_id?: string | null
          organization_id: string
          position?: number
          quantity: number
          request_id: string
          unit: string
        }
        Update: {
          description?: string
          id?: string
          item_id?: string | null
          organization_id?: string
          position?: number
          quantity?: number
          request_id?: string
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_request_items_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_request_items_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_request_items_organization_id_request_id_fkey"
            columns: ["organization_id", "request_id"]
            isOneToOne: false
            referencedRelation: "purchase_requests"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      purchase_requests: {
        Row: {
          approved_amount: number | null
          category: string
          chosen_quote_id: string | null
          created_at: string
          created_by: string | null
          decided_at: string | null
          decided_by: string | null
          farm_id: string | null
          field_id: string | null
          id: string
          is_demo: boolean
          needed_by: string | null
          notes: string | null
          number: number
          organization_id: string
          purpose: string
          requested_by: string | null
          round: number
          season_id: string | null
          status: string
          updated_at: string
          updated_by: string | null
          urgency: string
        }
        ComputedFields: never
        Insert: {
          approved_amount?: number | null
          category: string
          chosen_quote_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          needed_by?: string | null
          notes?: string | null
          number: number
          organization_id: string
          purpose: string
          requested_by?: string | null
          round?: number
          season_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          urgency?: string
        }
        Update: {
          approved_amount?: number | null
          category?: string
          chosen_quote_id?: string | null
          created_at?: string
          created_by?: string | null
          decided_at?: string | null
          decided_by?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          needed_by?: string | null
          notes?: string | null
          number?: number
          organization_id?: string
          purpose?: string
          requested_by?: string | null
          round?: number
          season_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
          urgency?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_requests_chosen_quote_fk"
            columns: ["chosen_quote_id"]
            isOneToOne: false
            referencedRelation: "purchase_quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requests_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_requests_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "purchase_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_requests_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          actions: string[]
          module: string
          role: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          actions: string[]
          module: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          actions?: string[]
          module?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      sales_contracts: {
        Row: {
          archived_at: string | null
          contact_id: string
          created_at: string
          created_by: string | null
          crop_id: string
          delivery_until: string | null
          document_id: string | null
          farm_id: string | null
          field_id: string | null
          id: string
          is_demo: boolean
          kind: string
          notes: string | null
          number: string | null
          organization_id: string
          payment_due: string | null
          price: number | null
          quantity: number
          season_id: string | null
          signed_at: string
          status: string
          unit: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          contact_id: string
          created_at?: string
          created_by?: string | null
          crop_id: string
          delivery_until?: string | null
          document_id?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          notes?: string | null
          number?: string | null
          organization_id: string
          payment_due?: string | null
          price?: number | null
          quantity: number
          season_id?: string | null
          signed_at?: string
          status?: string
          unit: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          contact_id?: string
          created_at?: string
          created_by?: string | null
          crop_id?: string
          delivery_until?: string | null
          document_id?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          kind?: string
          notes?: string | null
          number?: string | null
          organization_id?: string
          payment_due?: string | null
          price?: number | null
          quantity?: number
          season_id?: string | null
          signed_at?: string
          status?: string
          unit?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_contracts_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_contracts_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_contact_id_fkey"
            columns: ["organization_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      sales_deliveries: {
        Row: {
          amount: number | null
          contract_id: string
          created_at: string
          created_by: string | null
          delivered_at: string
          id: string
          notes: string | null
          organization_id: string
          plate: string | null
          price: number | null
          quantity: number
          quantity_kg: number | null
          request_key: string
          stock_movement_id: string | null
          ticket: string | null
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          contract_id: string
          created_at?: string
          created_by?: string | null
          delivered_at?: string
          id?: string
          notes?: string | null
          organization_id: string
          plate?: string | null
          price?: number | null
          quantity: number
          quantity_kg?: number | null
          request_key: string
          stock_movement_id?: string | null
          ticket?: string | null
          transaction_id?: string | null
        }
        Update: {
          amount?: number | null
          contract_id?: string
          created_at?: string
          created_by?: string | null
          delivered_at?: string
          id?: string
          notes?: string | null
          organization_id?: string
          plate?: string | null
          price?: number | null
          quantity?: number
          quantity_kg?: number | null
          request_key?: string
          stock_movement_id?: string | null
          ticket?: string | null
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_deliveries_organization_id_contract_id_fkey"
            columns: ["organization_id", "contract_id"]
            isOneToOne: false
            referencedRelation: "sales_contracts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sales_deliveries_organization_id_contract_id_fkey"
            columns: ["organization_id", "contract_id"]
            isOneToOne: false
            referencedRelation: "sales_contracts_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sales_deliveries_stock_movement_id_fkey"
            columns: ["stock_movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_deliveries_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_deliveries_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions_v"
            referencedColumns: ["id"]
          },
        ]
      }
      season_fields: {
        Row: {
          created_at: string
          created_by: string | null
          expected_harvest_date: string | null
          expected_yield_per_ha: number | null
          farm_id: string
          field_id: string
          id: string
          is_demo: boolean
          notes: string | null
          organization_id: string
          planted_area_ha: number | null
          planting_date: string | null
          population_per_ha: number | null
          season_id: string
          seed_rate_kg_ha: number | null
          seed_supplier: string | null
          stage: string | null
          updated_at: string
          updated_by: string | null
          variety_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expected_harvest_date?: string | null
          expected_yield_per_ha?: number | null
          farm_id: string
          field_id: string
          id?: string
          is_demo?: boolean
          notes?: string | null
          organization_id: string
          planted_area_ha?: number | null
          planting_date?: string | null
          population_per_ha?: number | null
          season_id: string
          seed_rate_kg_ha?: number | null
          seed_supplier?: string | null
          stage?: string | null
          updated_at?: string
          updated_by?: string | null
          variety_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expected_harvest_date?: string | null
          expected_yield_per_ha?: number | null
          farm_id?: string
          field_id?: string
          id?: string
          is_demo?: boolean
          notes?: string | null
          organization_id?: string
          planted_area_ha?: number | null
          planting_date?: string | null
          population_per_ha?: number | null
          season_id?: string
          seed_rate_kg_ha?: number | null
          seed_supplier?: string | null
          stage?: string | null
          updated_at?: string
          updated_by?: string | null
          variety_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "season_fields_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "season_fields_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "season_fields_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "season_fields_organization_id_variety_id_fkey"
            columns: ["organization_id", "variety_id"]
            isOneToOne: false
            referencedRelation: "varieties"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      seasons: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          crop_id: string
          cycle: string | null
          end_date: string | null
          estimated_cost: number | null
          expected_yield_per_ha: number | null
          farm_id: string
          id: string
          is_demo: boolean
          name: string
          notes: string | null
          organization_id: string
          responsible_employee_id: string | null
          start_date: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          crop_id: string
          cycle?: string | null
          end_date?: string | null
          estimated_cost?: number | null
          expected_yield_per_ha?: number | null
          farm_id: string
          id?: string
          is_demo?: boolean
          name: string
          notes?: string | null
          organization_id: string
          responsible_employee_id?: string | null
          start_date: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          crop_id?: string
          cycle?: string | null
          end_date?: string | null
          estimated_cost?: number | null
          expected_yield_per_ha?: number | null
          farm_id?: string
          id?: string
          is_demo?: boolean
          name?: string
          notes?: string | null
          organization_id?: string
          responsible_employee_id?: string | null
          start_date?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "seasons_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seasons_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "seasons_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seasons_responsible_fk"
            columns: ["organization_id", "responsible_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      stock_balances: {
        Row: {
          farm_id: string | null
          item_id: string
          location_id: string
          organization_id: string
          quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          farm_id?: string | null
          item_id: string
          location_id: string
          organization_id: string
          quantity?: number
          updated_at?: string
        }
        Update: {
          farm_id?: string | null
          item_id?: string
          location_id?: string
          organization_id?: string
          quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_balances_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_balances_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_balances_organization_id_location_id_fkey"
            columns: ["organization_id", "location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      stock_lots: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          farm_id: string | null
          id: string
          is_demo: boolean
          item_id: string
          lot_code: string
          organization_id: string
          quantity: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          item_id: string
          lot_code: string
          organization_id: string
          quantity?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          item_id?: string
          lot_code?: string
          organization_id?: string
          quantity?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_lots_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_lots_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_lots_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          activity_id: string | null
          balance_after: number | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          document_number: string | null
          farm_id: string | null
          field_id: string | null
          id: string
          is_demo: boolean
          item_id: string
          kind: string
          location_from_id: string | null
          location_to_id: string | null
          lot_code: string | null
          lot_expires_at: string | null
          lot_id: string | null
          notes: string | null
          occurred_at: string
          organization_id: string
          quantity: number
          reason: string | null
          season_id: string | null
          total_cost: number | null
          unit_cost: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          balance_after?: number | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          document_number?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          item_id: string
          kind: string
          location_from_id?: string | null
          location_to_id?: string | null
          lot_code?: string | null
          lot_expires_at?: string | null
          lot_id?: string | null
          notes?: string | null
          occurred_at?: string
          organization_id: string
          quantity: number
          reason?: string | null
          season_id?: string | null
          total_cost?: number | null
          unit_cost?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activity_id?: string | null
          balance_after?: number | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          document_number?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          item_id?: string
          kind?: string
          location_from_id?: string | null
          location_to_id?: string | null
          lot_code?: string | null
          lot_expires_at?: string | null
          lot_id?: string | null
          notes?: string | null
          occurred_at?: string
          organization_id?: string
          quantity?: number
          reason?: string | null
          season_id?: string | null
          total_cost?: number | null
          unit_cost?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_contact_id_fkey"
            columns: ["organization_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_location_from_id_fkey"
            columns: ["organization_id", "location_from_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_location_to_id_fkey"
            columns: ["organization_id", "location_to_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_lot_id_fkey"
            columns: ["organization_id", "lot_id"]
            isOneToOne: false
            referencedRelation: "stock_lots"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_movements_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      stock_reservations: {
        Row: {
          archived_at: string | null
          consumed: number
          created_at: string
          created_by: string | null
          farm_id: string | null
          field_id: string | null
          id: string
          is_demo: boolean
          item_id: string
          notes: string | null
          organization_id: string
          quantity: number
          season_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          consumed?: number
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          item_id: string
          notes?: string | null
          organization_id: string
          quantity: number
          season_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          archived_at?: string | null
          consumed?: number
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          item_id?: string
          notes?: string | null
          organization_id?: string
          quantity?: number
          season_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_reservations_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_reservations_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_reservations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_reservations_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_reservations_organization_id_item_id_fkey"
            columns: ["organization_id", "item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "stock_reservations_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      tasks: {
        Row: {
          activity_id: string | null
          archived_at: string | null
          assignee_employee_id: string | null
          assignee_user_id: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          farm_id: string | null
          field_id: string | null
          id: string
          is_demo: boolean
          organization_id: string
          priority: string
          season_id: string | null
          status: string
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          archived_at?: string | null
          assignee_employee_id?: string | null
          assignee_user_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          organization_id: string
          priority?: string
          season_id?: string | null
          status?: string
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activity_id?: string | null
          archived_at?: string | null
          assignee_employee_id?: string | null
          assignee_user_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          is_demo?: boolean
          organization_id?: string
          priority?: string
          season_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tasks_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "tasks_organization_id_assignee_employee_id_fkey"
            columns: ["organization_id", "assignee_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "tasks_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "tasks_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "tasks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          employee_id: string
          organization_id: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          organization_id: string
          team_id: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          organization_id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_organization_id_employee_id_fkey"
            columns: ["organization_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "team_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_organization_id_team_id_fkey"
            columns: ["organization_id", "team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          created_by: string | null
          farm_id: string | null
          id: string
          is_demo: boolean
          leader_employee_id: string | null
          name: string
          notes: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          leader_employee_id?: string | null
          name: string
          notes?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          farm_id?: string | null
          id?: string
          is_demo?: boolean
          leader_employee_id?: string | null
          name?: string
          notes?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teams_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "teams_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_organization_id_leader_employee_id_fkey"
            columns: ["organization_id", "leader_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      trade_flows: {
        Row: {
          commodity: string
          country: string
          fetched_at: string
          flow: string
          fob_usd: number
          kg: number
          month: number
          partial_until: string | null
          source: string
          source_url: string | null
          year: number
        }
        ComputedFields: never
        Insert: {
          commodity: string
          country: string
          fetched_at?: string
          flow: string
          fob_usd: number
          kg: number
          month?: number
          partial_until?: string | null
          source: string
          source_url?: string | null
          year: number
        }
        Update: {
          commodity?: string
          country?: string
          fetched_at?: string
          flow?: string
          fob_usd?: number
          kg?: number
          month?: number
          partial_until?: string | null
          source?: string
          source_url?: string | null
          year?: number
        }
        Relationships: []
      }
      transactions: {
        Row: {
          account_id: string | null
          activity_id: string | null
          amount: number
          archived_at: string | null
          budget_line_id: string | null
          category_id: string
          contact_id: string | null
          cost_center_id: string | null
          created_at: string
          created_by: string | null
          crop_id: string | null
          description: string
          document_number: string | null
          due_date: string
          equipment_id: string | null
          farm_id: string | null
          field_id: string | null
          id: string
          installment_count: number | null
          installment_group: string | null
          installment_number: number | null
          invoice_id: string | null
          is_demo: boolean
          issue_date: string
          kind: string
          loan_id: string | null
          notes: string | null
          organization_id: string
          paid_date: string | null
          payment_method: string | null
          purchase_order_id: string | null
          quantity: number | null
          quantity_unit: string | null
          rural_book: string | null
          rural_doc_type: number | null
          season_id: string | null
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          activity_id?: string | null
          amount: number
          archived_at?: string | null
          budget_line_id?: string | null
          category_id: string
          contact_id?: string | null
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          crop_id?: string | null
          description: string
          document_number?: string | null
          due_date: string
          equipment_id?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          installment_count?: number | null
          installment_group?: string | null
          installment_number?: number | null
          invoice_id?: string | null
          is_demo?: boolean
          issue_date?: string
          kind: string
          loan_id?: string | null
          notes?: string | null
          organization_id: string
          paid_date?: string | null
          payment_method?: string | null
          purchase_order_id?: string | null
          quantity?: number | null
          quantity_unit?: string | null
          rural_book?: string | null
          rural_doc_type?: number | null
          season_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_id?: string | null
          activity_id?: string | null
          amount?: number
          archived_at?: string | null
          budget_line_id?: string | null
          category_id?: string
          contact_id?: string | null
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          crop_id?: string | null
          description?: string
          document_number?: string | null
          due_date?: string
          equipment_id?: string | null
          farm_id?: string | null
          field_id?: string | null
          id?: string
          installment_count?: number | null
          installment_group?: string | null
          installment_number?: number | null
          invoice_id?: string | null
          is_demo?: boolean
          issue_date?: string
          kind?: string
          loan_id?: string | null
          notes?: string | null
          organization_id?: string
          paid_date?: string | null
          payment_method?: string | null
          purchase_order_id?: string | null
          quantity?: number | null
          quantity_unit?: string | null
          rural_book?: string | null
          rural_doc_type?: number | null
          season_id?: string | null
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transactions_budget_line_fk"
            columns: ["organization_id", "budget_line_id"]
            isOneToOne: false
            referencedRelation: "budget_lines"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_budget_line_fk"
            columns: ["organization_id", "budget_line_id"]
            isOneToOne: false
            referencedRelation: "budget_lines_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "financial_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_equipment_fk"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_loan_fk"
            columns: ["organization_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_loan_fk"
            columns: ["organization_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "loans_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_contact_id_fkey"
            columns: ["organization_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_cost_center_id_fkey"
            columns: ["organization_id", "cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      user_preferences: {
        Row: {
          created_at: string
          dashboard_layout: Json | null
          favorite_instruments: string[]
          market_region: string | null
          selected_farm_id: string | null
          units: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dashboard_layout?: Json | null
          favorite_instruments?: string[]
          market_region?: string | null
          selected_farm_id?: string | null
          units?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          dashboard_layout?: Json | null
          favorite_instruments?: string[]
          market_region?: string | null
          selected_farm_id?: string | null
          units?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      varieties: {
        Row: {
          created_at: string
          created_by: string | null
          crop_id: string
          cycle_days: number | null
          id: string
          is_demo: boolean
          name: string
          notes: string | null
          organization_id: string
          supplier: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          crop_id: string
          cycle_days?: number | null
          id?: string
          is_demo?: boolean
          name: string
          notes?: string | null
          organization_id: string
          supplier?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          crop_id?: string
          cycle_days?: number | null
          id?: string
          is_demo?: boolean
          name?: string
          notes?: string | null
          organization_id?: string
          supplier?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "varieties_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "varieties_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      weather_alert_events: {
        Row: {
          created_at: string
          data_status: string
          dedup_key: string
          farm_id: string
          fetched_at: string
          forecast_for: string | null
          id: string
          kind: string
          message: string
          observed_value: number | null
          organization_id: string
          provider: string
          rule_id: string | null
          threshold: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_status?: string
          dedup_key: string
          farm_id: string
          fetched_at: string
          forecast_for?: string | null
          id?: string
          kind: string
          message: string
          observed_value?: number | null
          organization_id: string
          provider: string
          rule_id?: string | null
          threshold?: number | null
        }
        Update: {
          created_at?: string
          data_status?: string
          dedup_key?: string
          farm_id?: string
          fetched_at?: string
          forecast_for?: string | null
          id?: string
          kind?: string
          message?: string
          observed_value?: number | null
          organization_id?: string
          provider?: string
          rule_id?: string | null
          threshold?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "weather_alert_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weather_alert_events_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "weather_alert_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      weather_alert_rules: {
        Row: {
          created_at: string
          created_by: string | null
          enabled: boolean
          farm_id: string
          id: string
          is_demo: boolean
          kind: string
          lookahead_days: number
          notes: string | null
          organization_id: string
          priority: string
          threshold: number
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          farm_id: string
          id?: string
          is_demo?: boolean
          kind: string
          lookahead_days?: number
          notes?: string | null
          organization_id: string
          priority?: string
          threshold: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          farm_id?: string
          id?: string
          is_demo?: boolean
          kind?: string
          lookahead_days?: number
          notes?: string | null
          organization_id?: string
          priority?: string
          threshold?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "weather_alert_rules_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "weather_alert_rules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      weather_cache: {
        Row: {
          fetched_at: string
          id: string
          last_error: string | null
          last_error_at: string | null
          lat: number
          lon: number
          payload: NonNullable<Json>
          provider: string
          source_url: string | null
          status: string
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          fetched_at: string
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          lat: number
          lon: number
          payload: NonNullable<Json>
          provider: string
          source_url?: string | null
          status?: string
          valid_until: string
        }
        Update: {
          fetched_at?: string
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          lat?: number
          lon?: number
          payload?: NonNullable<Json>
          provider?: string
          source_url?: string | null
          status?: string
          valid_until?: string
        }
        Relationships: []
      }
      webhook_events: {
        Row: {
          error: string | null
          event_id: string
          id: number
          processed_at: string | null
          provider: string
          received_at: string
          status: string
          type: string | null
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          event_id: string
          id?: never
          processed_at?: string | null
          provider: string
          received_at?: string
          status?: string
          type?: string | null
        }
        Update: {
          error?: string | null
          event_id?: string
          id?: never
          processed_at?: string | null
          provider?: string
          received_at?: string
          status?: string
          type?: string | null
        }
        Relationships: []
      }
      work_logs: {
        Row: {
          activity_id: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          farm_id: string | null
          hours: number
          id: string
          is_demo: boolean
          notes: string | null
          organization_id: string
          task_id: string | null
          updated_at: string
          updated_by: string | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id: string
          farm_id?: string | null
          hours: number
          id?: string
          is_demo?: boolean
          notes?: string | null
          organization_id: string
          task_id?: string | null
          updated_at?: string
          updated_by?: string | null
          work_date: string
        }
        Update: {
          activity_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string
          farm_id?: string | null
          hours?: number
          id?: string
          is_demo?: boolean
          notes?: string | null
          organization_id?: string
          task_id?: string | null
          updated_at?: string
          updated_by?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_logs_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "work_logs_organization_id_employee_id_fkey"
            columns: ["organization_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "work_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_logs_organization_id_task_id_fkey"
            columns: ["organization_id", "task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
    }
    Views: {
      account_balances: {
        Row: {
          agency: string | null
          archived_at: string | null
          balance: number | null
          bank: string | null
          bank_balance: number | null
          bank_balance_at: string | null
          bank_balance_source: string | null
          connection_id: string | null
          connection_status: string | null
          environment: string | null
          id: string | null
          initial_balance: number | null
          institution: string | null
          is_demo: boolean | null
          kind: string | null
          last_movement: string | null
          last_posted: string | null
          last_sync_at: string | null
          name: string | null
          number_masked: string | null
          organization_id: string | null
          to_reconcile: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "financial_accounts_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "bank_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_accounts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      budget_lines_v: {
        Row: {
          activity_id: string | null
          actual_date: string | null
          archived_at: string | null
          category_id: string | null
          category_name: string | null
          category_slug: string | null
          contact_id: string | null
          created_at: string | null
          created_by: string | null
          crop_id: string | null
          description: string | null
          equipment_id: string | null
          expense_type: string | null
          farm_id: string | null
          field_id: string | null
          id: string | null
          installments: number | null
          inventory_item_id: string | null
          is_demo: boolean | null
          is_extraordinary: boolean | null
          kind: string | null
          notes: string | null
          organization_id: string | null
          paid_amount: number | null
          payment_method: string | null
          payment_terms: string | null
          planned_date: string | null
          quantity: number | null
          realized_amount: number | null
          recurrence: string | null
          recurrence_group: string | null
          season_id: string | null
          status: string | null
          subcategory: string | null
          total_amount: number | null
          tx_count: number | null
          unit: string | null
          unit_price: number | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "budget_lines_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "financial_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_lines_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_contact_id_fkey"
            columns: ["organization_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_equipment_id_fkey"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_inventory_item_id_fkey"
            columns: ["organization_id", "inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_inventory_item_id_fkey"
            columns: ["organization_id", "inventory_item_id"]
            isOneToOne: false
            referencedRelation: "inventory_items_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "budget_lines_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      integration_status: {
        Row: {
          at: string | null
          duration_ms: number | null
          error: string | null
          http_status: number | null
          provider: string | null
          status: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      inventory_items_v: {
        Row: {
          active_ingredient: string | null
          archived_at: string | null
          available: number | null
          average_cost: number | null
          category: string | null
          created_at: string | null
          created_by: string | null
          crop_id: string | null
          current_quantity: number | null
          expired_quantity: number | null
          expiring_quantity: number | null
          farm_id: string | null
          id: string | null
          is_demo: boolean | null
          is_divergent: boolean | null
          is_idle: boolean | null
          is_low: boolean | null
          last_movement_at: string | null
          location_id: string | null
          min_quantity: number | null
          name: string | null
          next_expiry: string | null
          notes: string | null
          organization_id: string | null
          registration_number: string | null
          reserved: number | null
          stock_value: number | null
          supplier_id: string | null
          unit: string | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "inventory_items_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inventory_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_items_organization_id_location_id_fkey"
            columns: ["organization_id", "location_id"]
            isOneToOne: false
            referencedRelation: "inventory_locations"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "inventory_items_organization_id_supplier_id_fkey"
            columns: ["organization_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      loans_v: {
        Row: {
          account_id: string | null
          amortization: string | null
          archived_at: string | null
          contract_date: string | null
          created_at: string | null
          created_by: string | null
          farm_id: string | null
          first_due: string | null
          id: string | null
          installments: number | null
          is_demo: boolean | null
          kind: string | null
          lender: string | null
          next_amount: number | null
          next_due: string | null
          notes: string | null
          open_amount: number | null
          open_count: number | null
          organization_id: string | null
          paid_amount: number | null
          principal: number | null
          rate_month_pct: number | null
          total_installments: number | null
          total_interest: number | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "loans_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "loans_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_plans_v: {
        Row: {
          archived_at: string | null
          brand: string | null
          created_at: string | null
          created_by: string | null
          equipment_id: string | null
          equipment_kind: string | null
          equipment_name: string | null
          equipment_status: string | null
          every_days: number | null
          every_hours: number | null
          every_km: number | null
          farm_id: string | null
          hour_meter: number | null
          id: string | null
          is_demo: boolean | null
          item: string | null
          last_done_date: string | null
          last_done_hours: number | null
          last_done_km: number | null
          model: string | null
          next_date: string | null
          next_hours: number | null
          next_km: number | null
          notes: string | null
          odometer_km: number | null
          organization_id: string | null
          remaining_days: number | null
          remaining_hours: number | null
          remaining_km: number | null
          situation: string | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "maintenance_plans_organization_id_equipment_id_fkey"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "maintenance_plans_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_contracts_v: {
        Row: {
          archived_at: string | null
          billed: number | null
          contact_id: string | null
          contact_name: string | null
          created_at: string | null
          created_by: string | null
          crop_id: string | null
          crop_name: string | null
          delivered: number | null
          delivery_until: string | null
          document_id: string | null
          farm_id: string | null
          field_id: string | null
          id: string | null
          is_demo: boolean | null
          kind: string | null
          notes: string | null
          number: string | null
          organization_id: string | null
          payment_due: string | null
          price: number | null
          quantity: number | null
          remaining: number | null
          season_id: string | null
          signed_at: string | null
          situation: string | null
          status: string | null
          total_value: number | null
          unit: string | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "sales_contracts_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_contracts_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_contact_id_fkey"
            columns: ["organization_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_contracts_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      supplier_performance: {
        Row: {
          avg_delivery_days: number | null
          delivered: number | null
          last_order: string | null
          late_open: number | null
          on_time: number | null
          orders: number | null
          organization_id: string | null
          supplier_id: string | null
          supplier_name: string | null
          total_bought: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "purchase_orders_organization_id_supplier_id_fkey"
            columns: ["organization_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      transactions_v: {
        Row: {
          account_id: string | null
          activity_id: string | null
          amount: number | null
          archived_at: string | null
          budget_line_id: string | null
          category_id: string | null
          category_name: string | null
          category_slug: string | null
          contact_id: string | null
          cost_center_id: string | null
          created_at: string | null
          created_by: string | null
          crop_id: string | null
          description: string | null
          document_number: string | null
          due_date: string | null
          equipment_id: string | null
          farm_id: string | null
          field_id: string | null
          id: string | null
          installment_count: number | null
          installment_group: string | null
          installment_number: number | null
          invoice_id: string | null
          is_demo: boolean | null
          issue_date: string | null
          kind: string | null
          loan_id: string | null
          notes: string | null
          organization_id: string | null
          paid_date: string | null
          payment_id: string | null
          payment_method: string | null
          payment_status: string | null
          purchase_order_id: string | null
          quantity: number | null
          quantity_unit: string | null
          rural_book: string | null
          rural_doc_type: number | null
          season_id: string | null
          situation: string | null
          status: string | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "transactions_budget_line_fk"
            columns: ["organization_id", "budget_line_id"]
            isOneToOne: false
            referencedRelation: "budget_lines"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_budget_line_fk"
            columns: ["organization_id", "budget_line_id"]
            isOneToOne: false
            referencedRelation: "budget_lines_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "financial_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_crop_id_fkey"
            columns: ["crop_id"]
            isOneToOne: false
            referencedRelation: "crops"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_equipment_fk"
            columns: ["organization_id", "equipment_id"]
            isOneToOne: false
            referencedRelation: "equipment"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_loan_fk"
            columns: ["organization_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_loan_fk"
            columns: ["organization_id", "loan_id"]
            isOneToOne: false
            referencedRelation: "loans_v"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "account_balances"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_account_id_fkey"
            columns: ["organization_id", "account_id"]
            isOneToOne: false
            referencedRelation: "financial_accounts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_activity_id_fkey"
            columns: ["organization_id", "activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_contact_id_fkey"
            columns: ["organization_id", "contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_cost_center_id_fkey"
            columns: ["organization_id", "cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_farm_id_fkey"
            columns: ["organization_id", "farm_id"]
            isOneToOne: false
            referencedRelation: "farms"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_field_id_fkey"
            columns: ["organization_id", "field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_organization_id_season_id_fkey"
            columns: ["organization_id", "season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "transactions_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_invitation: { Args: { p_token: string }; Returns: string }
      ai_finance_facts: {
        Args: { p_farm?: string; p_org: string; p_today?: string }
        Returns: Json
      }
      bank_create_entry: { Args: { p: Json; p_bank: string }; Returns: string }
      bank_import_open_finance: {
        Args: { p: Json; p_account: string }
        Returns: Json
      }
      bank_import_statement: {
        Args: { p: Json; p_account: string }
        Returns: Json
      }
      bank_reconcile: {
        Args: { p_bank: string; p_transaction: string }
        Returns: undefined
      }
      bank_set_status: {
        Args: { p_action: string; p_bank: string; p_note?: string }
        Returns: undefined
      }
      bank_suggestions: {
        Args: { p_account: string }
        Returns: {
          amount: number
          bank_transaction_id: string
          contact_name: string
          days: number
          description: string
          ref_date: string
          score: number
          status: string
          transaction_id: string
        }[]
      }
      can_approve_payment: { Args: { p_org: string }; Returns: boolean }
      can_approve_purchase: {
        Args: { p_amount: number; p_org: string }
        Returns: boolean
      }
      charge_delete: { Args: { p_id: string }; Returns: undefined }
      charge_save: { Args: { p: Json }; Returns: string }
      clear_demo_data: { Args: { p_org: string }; Returns: undefined }
      complete_maintenance: {
        Args: {
          p_account?: string
          p_date: string
          p_expense?: boolean
          p_hours?: number
          p_km?: number
          p_labor?: number
          p_notes?: string
          p_paid?: boolean
          p_parts?: number
          p_plan: string
          p_provider?: string
        }
        Returns: string
      }
      contract_deliver: { Args: { p: Json }; Returns: string }
      create_budget_lines: { Args: { p_rows: Json }; Returns: number }
      create_invitation: {
        Args: {
          p_all_farms: boolean
          p_email: string
          p_farm_ids: string[]
          p_org: string
          p_role: Database["public"]["Enums"]["app_role"]
        }
        Returns: string
      }
      create_loan: { Args: { p: Json }; Returns: string }
      create_organization: {
        Args: {
          p_city: string
          p_farm?: Json
          p_main_crop?: string
          p_name: string
          p_state: string
        }
        Returns: string
      }
      create_transactions: { Args: { p_rows: Json }; Returns: number }
      dashboard_summary: {
        Args: { p_farm?: string; p_org: string }
        Returns: Json
      }
      equipment_costs: {
        Args: { p_farm?: string; p_from: string; p_org: string; p_to: string }
        Returns: {
          cost_per_hour: number
          depreciation: number
          depreciation_missing: boolean
          equipment_id: string
          farm_id: string
          fuel_cost: number
          fuel_liters: number
          hours: number
          kind: string
          km: number
          km_per_liter: number
          liters_per_hour: number
          maintenance_cost: number
          name: string
          other_cost: number
          total: number
        }[]
      }
      evaluate_weather_rules: {
        Args: { p_cache: string; p_farm: string }
        Returns: number
      }
      farms_with_weather_rules: {
        Args: Record<PropertyKey, never>
        Returns: {
          farm_id: string
          latitude: number
          longitude: number
        }[]
      }
      field_results: {
        Args: { p_org: string; p_season: string }
        Returns: {
          area_ha: number
          cost_per_ha: number
          field_id: string
          field_name: string
          harvested_kg: number
          inputs_cost: number
          labor_cost: number
          machine_cost: number
          other_cost: number
          total_cost: number
          yield_per_ha: number
        }[]
      }
      get_invitation: {
        Args: { p_token: string }
        Returns: {
          email: string
          expires_at: string
          organization_name: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
        }[]
      }
      import_apply: { Args: { p: Json }; Returns: Json }
      invoice_save: { Args: { p: Json }; Returns: Json }
      invoice_set_status: {
        Args: {
          p_code?: string
          p_id: string
          p_message: string
          p_protocol?: string
          p_status: string
        }
        Returns: undefined
      }
      invoice_to_stock: {
        Args: { p_id: string; p_items: Json; p_location?: string }
        Returns: number
      }
      invoice_update: { Args: { p: Json; p_id: string }; Returns: undefined }
      list_members: {
        Args: { p_org: string }
        Returns: {
          all_farms: boolean
          created_at: string
          email: string
          farm_ids: string[]
          full_name: string
          membership_id: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
          user_id: string
        }[]
      }
      marketplace_counters: {
        Args: Record<PropertyKey, never>
        Returns: {
          favorites: number
          my_active_listings: number
          unread_messages: number
        }[]
      }
      moderate_listing: {
        Args: { p_decision: string; p_listing: string; p_note?: string }
        Returns: undefined
      }
      my_permissions: {
        Args: { p_org: string }
        Returns: {
          actions: string[]
          all_farms: boolean
          farm_ids: string[]
          module: string
          role: Database["public"]["Enums"]["app_role"]
        }[]
      }
      payment_cancel: {
        Args: { p_id: string; p_note: string }
        Returns: undefined
      }
      payment_confirm: {
        Args: {
          p_account?: string
          p_date: string
          p_document?: string
          p_id: string
          p_note?: string
        }
        Returns: undefined
      }
      payment_decide: {
        Args: { p_action: string; p_ids: string[]; p_note?: string }
        Returns: number
      }
      payment_provider_update: {
        Args: { p: Json; p_id: string }
        Returns: string
      }
      payment_refund: {
        Args: { p_id: string; p_note: string }
        Returns: undefined
      }
      payment_request: {
        Args: { p_items: Json; p_org: string }
        Returns: number
      }
      payment_review: {
        Args: { p_farm?: string; p_horizon?: number; p_org: string }
        Returns: {
          amount: number
          bank_status: string
          category_name: string
          charge_document_id: string
          charge_id: string
          charge_kind: string
          contact_id: string
          contact_name: string
          days: number
          description: string
          due_date: string
          farm_id: string
          highlight: boolean
          invoice_document_id: string
          invoice_id: string
          invoice_number: string
          overdue: boolean
          payment_id: string
          payment_method: string
          payment_status: string
          possible_duplicate: boolean
          purchase_order_id: string
          purchase_request_id: string
          transaction_id: string
        }[]
      }
      purchase_cancel: {
        Args: { p_note: string; p_request: string }
        Returns: undefined
      }
      purchase_create_order: {
        Args: {
          p_expected?: string
          p_first_due?: string
          p_notes?: string
          p_request: string
        }
        Returns: string
      }
      purchase_create_payables: {
        Args: { p_dues?: Json; p_order: string }
        Returns: number
      }
      purchase_decide: {
        Args: {
          p_action: string
          p_note?: string
          p_quote: string
          p_request: string
        }
        Returns: undefined
      }
      purchase_delete_quote: { Args: { p_quote: string }; Returns: undefined }
      purchase_receive: { Args: { p: Json; p_order: string }; Returns: string }
      purchase_save_quote: { Args: { p: Json }; Returns: string }
      purchase_save_request: { Args: { p: Json }; Returns: string }
      purchase_submit: {
        Args: { p_note?: string; p_quote: string; p_request: string }
        Returns: undefined
      }
      register_activity: {
        Args: { p_activity: Json; p_inputs?: Json; p_usage?: Json }
        Returns: string
      }
      respond_offer: {
        Args: { p_action: string; p_message: string }
        Returns: undefined
      }
      season_results: {
        Args: { p_farm?: string; p_org: string; p_season?: string }
        Returns: {
          area_ha: number
          budget_cost: number
          budget_revenue: number
          contracted_kg: number
          cost_per_ha: number
          cost_per_sack: number
          crop_name: string
          expected_yield: number
          farm_id: string
          farm_name: string
          harvested_kg: number
          inputs_cost: number
          labor_cost: number
          machine_cost: number
          other_cost: number
          result: number
          revenue: number
          revenue_received: number
          sack_kg: number
          season_id: string
          season_name: string
          start_date: string
          status: string
          total_cost: number
          yield_per_ha: number
        }[]
      }
      seed_demo_data: { Args: { p_org: string }; Returns: string }
      set_member_access: {
        Args: {
          p_all_farms: boolean
          p_farm_ids: string[]
          p_membership: string
          p_role: Database["public"]["Enums"]["app_role"]
          p_status?: string
        }
        Returns: undefined
      }
      take_rate_slot: {
        Args: { p_interval_ms: number; p_key: string }
        Returns: boolean
      }
      update_equipment_meters: {
        Args: { p_equipment: string; p_hours?: number; p_km?: number }
        Returns: undefined
      }
      upsert_official_quotes: { Args: { p_rows: Json }; Returns: number }
      verify_cron_secret: { Args: { p_secret: string }; Returns: boolean }
    }
    Enums: {
      app_role:
        | "owner"
        | "admin"
        | "manager"
        | "agronomist"
        | "finance"
        | "operator"
        | "viewer"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "owner",
        "admin",
        "manager",
        "agronomist",
        "finance",
        "operator",
        "viewer",
      ],
    },
  },
} as const
