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
    PostgrestVersion: "14.17"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      ads: {
        Row: {
          created_at: string
          ends_at: string | null
          id: string
          last_channel_push: string | null
          link: string | null
          message: string
          priority: number
          published_to: Json | null
          starts_at: string | null
          status: string
          title: string
        }
        Insert: {
          created_at?: string
          ends_at?: string | null
          id?: string
          last_channel_push?: string | null
          link?: string | null
          message: string
          priority?: number
          published_to?: Json | null
          starts_at?: string | null
          status?: string
          title: string
        }
        Update: {
          created_at?: string
          ends_at?: string | null
          id?: string
          last_channel_push?: string | null
          link?: string | null
          message?: string
          priority?: number
          published_to?: Json | null
          starts_at?: string | null
          status?: string
          title?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          admin_email: string | null
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: string | null
        }
        Insert: {
          action: string
          admin_email?: string | null
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
        }
        Update: {
          action?: string
          admin_email?: string | null
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: string | null
        }
        Relationships: []
      }
      auto_recovery_log: {
        Row: {
          app_version: string | null
          created_at: string
          device_id: string | null
          id: string
          message: string
          origin: string
          severity: string | null
        }
        Insert: {
          app_version?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          message: string
          origin: string
          severity?: string | null
        }
        Update: {
          app_version?: string | null
          created_at?: string
          device_id?: string | null
          id?: string
          message?: string
          origin?: string
          severity?: string | null
        }
        Relationships: []
      }
      channel_publish_log: {
        Row: {
          channel: string
          entity_id: string
          entity_type: string
          error_message: string | null
          id: string
          published_at: string
          status: string
        }
        Insert: {
          channel: string
          entity_id: string
          entity_type: string
          error_message?: string | null
          id?: string
          published_at?: string
          status?: string
        }
        Update: {
          channel?: string
          entity_id?: string
          entity_type?: string
          error_message?: string | null
          id?: string
          published_at?: string
          status?: string
        }
        Relationships: []
      }
      event_warehouse: {
        Row: {
          backend_id: string
          created_at: number
          id: number
          mirrored_at: string
          payload: Json
          source: string
        }
        Insert: {
          backend_id: string
          created_at: number
          id?: never
          mirrored_at?: string
          payload: Json
          source: string
        }
        Update: {
          backend_id?: string
          created_at?: number
          id?: never
          mirrored_at?: string
          payload?: Json
          source?: string
        }
        Relationships: []
      }
      finance: {
        Row: {
          amount: number
          category: string | null
          created_at: string
          description: string
          id: string
          type: string
        }
        Insert: {
          amount: number
          category?: string | null
          created_at?: string
          description: string
          id?: string
          type: string
        }
        Update: {
          amount?: number
          category?: string | null
          created_at?: string
          description?: string
          id?: string
          type?: string
        }
        Relationships: []
      }
      followups: {
        Row: {
          address: string | null
          category: string | null
          created_at: string
          full_name: string
          history: Json | null
          id: string
          last_submission_title: string | null
          note: string | null
          phone: string
          reason: string | null
          source: string
          status: string
          submission_count: number
          updated_at: string
        }
        Insert: {
          address?: string | null
          category?: string | null
          created_at?: string
          full_name: string
          history?: Json | null
          id?: string
          last_submission_title?: string | null
          note?: string | null
          phone: string
          reason?: string | null
          source?: string
          status?: string
          submission_count?: number
          updated_at?: string
        }
        Update: {
          address?: string | null
          category?: string | null
          created_at?: string
          full_name?: string
          history?: Json | null
          id?: string
          last_submission_title?: string | null
          note?: string | null
          phone?: string
          reason?: string | null
          source?: string
          status?: string
          submission_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      mirror_cursor: {
        Row: {
          cursor: number
          source: string
          updated_at: string
        }
        Insert: {
          cursor?: number
          source: string
          updated_at?: string
        }
        Update: {
          cursor?: number
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          category: string | null
          created_at: string
          id: string
          is_read: boolean
          message: string
          title: string
        }
        Insert: {
          category?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          title: string
        }
        Update: {
          category?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          title?: string
        }
        Relationships: []
      }
      offers: {
        Row: {
          created_at: string
          description: string
          discount_percent: number | null
          id: string
          image_url: string | null
          is_featured: boolean
          last_channel_push: string | null
          offer_price: number | null
          original_price: number | null
          published_to: Json | null
          status: string
          title: string
          video_url: string | null
        }
        Insert: {
          created_at?: string
          description: string
          discount_percent?: number | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          last_channel_push?: string | null
          offer_price?: number | null
          original_price?: number | null
          published_to?: Json | null
          status?: string
          title: string
          video_url?: string | null
        }
        Update: {
          created_at?: string
          description?: string
          discount_percent?: number | null
          id?: string
          image_url?: string | null
          is_featured?: boolean
          last_channel_push?: string | null
          offer_price?: number | null
          original_price?: number | null
          published_to?: Json | null
          status?: string
          title?: string
          video_url?: string | null
        }
        Relationships: []
      }
      phone_otp: {
        Row: {
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          phone: string
          used: boolean
        }
        Insert: {
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          phone: string
          used?: boolean
        }
        Update: {
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          phone?: string
          used?: boolean
        }
        Relationships: []
      }
      public_cache: {
        Row: {
          cache_key: string
          category: string | null
          generation: number
          kind: string
          payload: Json
          updated_at: string
        }
        Insert: {
          cache_key: string
          category?: string | null
          generation: number
          kind: string
          payload: Json
          updated_at?: string
        }
        Update: {
          cache_key?: string
          category?: string | null
          generation?: number
          kind?: string
          payload?: Json
          updated_at?: string
        }
        Relationships: []
      }
      releases: {
        Row: {
          created_at: string
          description: string
          file_url: string | null
          id: string
          notes: string | null
          platform: string
          size: string | null
          title: string
          version: string
        }
        Insert: {
          created_at?: string
          description: string
          file_url?: string | null
          id?: string
          notes?: string | null
          platform: string
          size?: string | null
          title: string
          version: string
        }
        Update: {
          created_at?: string
          description?: string
          file_url?: string | null
          id?: string
          notes?: string | null
          platform?: string
          size?: string | null
          title?: string
          version?: string
        }
        Relationships: []
      }
      settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      submissions: {
        Row: {
          address: string | null
          admin_note: string | null
          attachments: Json | null
          category: string
          created_at: string
          currency: string | null
          description: string | null
          fields: Json | null
          full_name: string
          history: Json | null
          id: string
          last_channel_push: string | null
          phone: string
          phone_verified: boolean
          price: number | null
          published_at: string | null
          published_to: Json | null
          sold_at: string | null
          status: string
          title: string
          type: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          admin_note?: string | null
          attachments?: Json | null
          category: string
          created_at?: string
          currency?: string | null
          description?: string | null
          fields?: Json | null
          full_name: string
          history?: Json | null
          id?: string
          last_channel_push?: string | null
          phone: string
          phone_verified?: boolean
          price?: number | null
          published_at?: string | null
          published_to?: Json | null
          sold_at?: string | null
          status?: string
          title: string
          type: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          admin_note?: string | null
          attachments?: Json | null
          category?: string
          created_at?: string
          currency?: string | null
          description?: string | null
          fields?: Json | null
          full_name?: string
          history?: Json | null
          id?: string
          last_channel_push?: string | null
          phone?: string
          phone_verified?: boolean
          price?: number | null
          published_at?: string | null
          published_to?: Json | null
          sold_at?: string | null
          status?: string
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          created_at: string
          email: string
          id: string
          last_login_at: string | null
          must_change_password: boolean
          name: string
          role: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          last_login_at?: string | null
          must_change_password?: boolean
          name: string
          role?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          last_login_at?: string | null
          must_change_password?: boolean
          name?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      daily_submissions: {
        Row: {
          category: string | null
          count: number | null
          day: string | null
        }
        Relationships: []
      }
      monthly_revenue: {
        Row: {
          month: string | null
          total: number | null
          transactions: number | null
          type: string | null
        }
        Relationships: []
      }
      pending_reviews: {
        Row: {
          category: string | null
          created_at: string | null
          entity_type: string | null
          full_name: string | null
          id: string | null
          phone: string | null
          title: string | null
        }
        Insert: {
          category?: string | null
          created_at?: string | null
          entity_type?: never
          full_name?: string | null
          id?: never
          phone?: string | null
          title?: string | null
        }
        Update: {
          category?: string | null
          created_at?: string | null
          entity_type?: never
          full_name?: string | null
          id?: never
          phone?: string | null
          title?: string | null
        }
        Relationships: []
      }
      recent_activity: {
        Row: {
          created_at: string | null
          entity_type: string | null
          id: string | null
          status: string | null
          title: string | null
        }
        Relationships: []
      }
      submissions_stats: {
        Row: {
          category: string | null
          count: number | null
          newest: string | null
          oldest: string | null
          status: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      cleanup_expired_otp: { Args: never; Returns: undefined }
      get_platform_stats: {
        Args: never
        Returns: {
          ads_count: number
          offers_count: number
          pending_count: number
          published_count: number
          releases_count: number
          submissions_count: number
        }[]
      }
      search_submissions: {
        Args: { result_limit?: number; search_query: string }
        Returns: {
          address: string | null
          admin_note: string | null
          attachments: Json | null
          category: string
          created_at: string
          currency: string | null
          description: string | null
          fields: Json | null
          full_name: string
          history: Json | null
          id: string
          last_channel_push: string | null
          phone: string
          phone_verified: boolean
          price: number | null
          published_at: string | null
          published_to: Json | null
          sold_at: string | null
          status: string
          title: string
          type: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "submissions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
    }
    Enums: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
