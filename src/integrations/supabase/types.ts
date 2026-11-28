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
    PostgrestVersion: "14.5"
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
      activity_events: {
        Row: {
          action: string
          actor_id: string
          created_at: string | null
          id: string
          item_id: string | null
          item_type: string | null
          metadata: Json | null
          team_id: string | null
        }
        Insert: {
          action: string
          actor_id: string
          created_at?: string | null
          id?: string
          item_id?: string | null
          item_type?: string | null
          metadata?: Json | null
          team_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string | null
          id?: string
          item_id?: string | null
          item_type?: string | null
          metadata?: Json | null
          team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_allowance_adjustments: {
        Row: {
          admin_id: string | null
          allowance_period_id: string | null
          created_at: string
          id: string
          new_tokens_granted: number
          new_tokens_used: number
          previous_tokens_granted: number
          previous_tokens_used: number
          user_id: string | null
          via: string
        }
        Insert: {
          admin_id?: string | null
          allowance_period_id?: string | null
          created_at?: string
          id?: string
          new_tokens_granted: number
          new_tokens_used: number
          previous_tokens_granted: number
          previous_tokens_used: number
          user_id?: string | null
          via: string
        }
        Update: {
          admin_id?: string | null
          allowance_period_id?: string | null
          created_at?: string
          id?: string
          new_tokens_granted?: number
          new_tokens_used?: number
          previous_tokens_granted?: number
          previous_tokens_used?: number
          user_id?: string | null
          via?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_allowance_adjustments_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_allowance_adjustments_allowance_period_id_fkey"
            columns: ["allowance_period_id"]
            isOneToOne: false
            referencedRelation: "ai_allowance_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_allowance_adjustments_allowance_period_id_fkey"
            columns: ["allowance_period_id"]
            isOneToOne: false
            referencedRelation: "v_ai_allowance_current"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_allowance_adjustments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_allowance_periods: {
        Row: {
          created_at: string
          id: string
          metadata: Json
          period_end: string
          period_start: string
          source: string | null
          tokens_granted: number
          tokens_used: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          metadata?: Json
          period_end: string
          period_start: string
          source?: string | null
          tokens_granted?: number
          tokens_used?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          metadata?: Json
          period_end?: string
          period_start?: string
          source?: string | null
          tokens_granted?: number
          tokens_used?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_credit_settings: {
        Row: {
          description: string | null
          key: string
          value_int: number
        }
        Insert: {
          description?: string | null
          key: string
          value_int: number
        }
        Update: {
          description?: string | null
          key?: string
          value_int?: number
        }
        Relationships: []
      }
      ai_insights: {
        Row: {
          created_at: string | null
          id: string
          item_id: string
          item_type: string
          quality: Json | null
          recommendations: Json | null
          summary: string | null
          tags: Json | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          item_id: string
          item_type: string
          quality?: Json | null
          recommendations?: Json | null
          summary?: string | null
          tags?: Json | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          item_id?: string
          item_type?: string
          quality?: Json | null
          recommendations?: Json | null
          summary?: string | null
          tags?: Json | null
          updated_at?: string | null
        }
        Relationships: []
      }
      blog_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          parent_id: string | null
          slug: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          parent_id?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          parent_id?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "blog_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_media: {
        Row: {
          alt_text: string | null
          created_at: string
          file_size: number | null
          height: number | null
          id: string
          mime_type: string | null
          uploaded_by: string | null
          url: string
          width: number | null
        }
        Insert: {
          alt_text?: string | null
          created_at?: string
          file_size?: number | null
          height?: number | null
          id?: string
          mime_type?: string | null
          uploaded_by?: string | null
          url: string
          width?: number | null
        }
        Update: {
          alt_text?: string | null
          created_at?: string
          file_size?: number | null
          height?: number | null
          id?: string
          mime_type?: string | null
          uploaded_by?: string | null
          url?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "blog_media_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_post_categories: {
        Row: {
          category_id: string
          created_at: string
          id: string
          post_id: string
        }
        Insert: {
          category_id: string
          created_at?: string
          id?: string
          post_id: string
        }
        Update: {
          category_id?: string
          created_at?: string
          id?: string
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_post_categories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "blog_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blog_post_categories_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "blog_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_post_revisions: {
        Row: {
          content: string | null
          created_at: string
          created_by: string | null
          excerpt: string | null
          id: string
          post_id: string
          revision_number: number
          title: string
        }
        Insert: {
          content?: string | null
          created_at?: string
          created_by?: string | null
          excerpt?: string | null
          id?: string
          post_id: string
          revision_number?: number
          title: string
        }
        Update: {
          content?: string | null
          created_at?: string
          created_by?: string | null
          excerpt?: string | null
          id?: string
          post_id?: string
          revision_number?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_post_revisions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blog_post_revisions_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "blog_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_post_tags: {
        Row: {
          created_at: string
          id: string
          post_id: string
          tag_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          tag_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_post_tags_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "blog_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blog_post_tags_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "blog_tags"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_posts: {
        Row: {
          author_id: string | null
          content: string | null
          created_at: string
          excerpt: string | null
          featured_image_id: string | null
          id: string
          og_image_url: string | null
          published_at: string | null
          seo_description: string | null
          seo_title: string | null
          slug: string
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          author_id?: string | null
          content?: string | null
          created_at?: string
          excerpt?: string | null
          featured_image_id?: string | null
          id?: string
          og_image_url?: string | null
          published_at?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          author_id?: string | null
          content?: string | null
          created_at?: string
          excerpt?: string | null
          featured_image_id?: string | null
          id?: string
          og_image_url?: string | null
          published_at?: string | null
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blog_posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blog_posts_featured_image_id_fkey"
            columns: ["featured_image_id"]
            isOneToOne: false
            referencedRelation: "blog_media"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_tags: {
        Row: {
          created_at: string
          id: string
          name: string
          slug: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          slug: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      collection_items: {
        Row: {
          collection_id: string
          created_at: string | null
          id: string
          item_id: string
          item_type: string
          sort_order: number | null
        }
        Insert: {
          collection_id: string
          created_at?: string | null
          id?: string
          item_id: string
          item_type: string
          sort_order?: number | null
        }
        Update: {
          collection_id?: string
          created_at?: string | null
          id?: string
          item_id?: string
          item_type?: string
          sort_order?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "collection_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
        ]
      }
      collections: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          is_public: boolean | null
          owner_id: string
          team_id: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          is_public?: boolean | null
          owner_id: string
          team_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          is_public?: boolean | null
          owner_id?: string
          team_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "collections_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collections_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          content: string
          created_at: string | null
          edited: boolean | null
          id: string
          item_id: string
          item_type: string
          parent_id: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string | null
          edited?: boolean | null
          id?: string
          item_id: string
          item_type: string
          parent_id?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string | null
          edited?: boolean | null
          id?: string
          item_id?: string
          item_type?: string
          parent_id?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      github_sync_queue: {
        Row: {
          artifact_id: string
          artifact_type: string
          attempts: number
          claimed_at: string | null
          created_at: string
          id: string
          last_error: string | null
          next_attempt_at: string | null
          operation: string
          owner_user_id: string | null
          payload: Json
          status: string
          team_id: string | null
          updated_at: string
        }
        Insert: {
          artifact_id: string
          artifact_type: string
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string | null
          operation: string
          owner_user_id?: string | null
          payload?: Json
          status?: string
          team_id?: string | null
          updated_at?: string
        }
        Update: {
          artifact_id?: string
          artifact_type?: string
          attempts?: number
          claimed_at?: string | null
          created_at?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string | null
          operation?: string
          owner_user_id?: string | null
          payload?: Json
          status?: string
          team_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      github_sync_state: {
        Row: {
          artifact_id: string
          artifact_type: string
          branch: string
          created_at: string
          id: string
          last_synced_at: string
          path: string
          repo: string
          sha: string | null
          target_id: string
          target_scope: string
          updated_at: string
        }
        Insert: {
          artifact_id: string
          artifact_type: string
          branch: string
          created_at?: string
          id?: string
          last_synced_at?: string
          path: string
          repo: string
          sha?: string | null
          target_id: string
          target_scope: string
          updated_at?: string
        }
        Update: {
          artifact_id?: string
          artifact_type?: string
          branch?: string
          created_at?: string
          id?: string
          last_synced_at?: string
          path?: string
          repo?: string
          sha?: string | null
          target_id?: string
          target_scope?: string
          updated_at?: string
        }
        Relationships: []
      }
      llm_call_configs: {
        Row: {
          call_site: string
          created_at: string
          description: string | null
          enabled: boolean
          extra_options: Json
          max_tokens: number | null
          model: string
          provider: string
          system_prompt: string | null
          temperature: number | null
          tier: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          call_site: string
          created_at?: string
          description?: string | null
          enabled?: boolean
          extra_options?: Json
          max_tokens?: number | null
          model: string
          provider?: string
          system_prompt?: string | null
          temperature?: number | null
          tier?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          call_site?: string
          created_at?: string
          description?: string | null
          enabled?: boolean
          extra_options?: Json
          max_tokens?: number | null
          model?: string
          provider?: string
          system_prompt?: string | null
          temperature?: number | null
          tier?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      llm_model_alerts: {
        Row: {
          action_taken: string | null
          call_site: string | null
          created_at: string
          detail: Json
          id: string
          kind: string
          model_id: string | null
          provider: string | null
          resolved_at: string | null
          resolved_by: string | null
          tier: string | null
        }
        Insert: {
          action_taken?: string | null
          call_site?: string | null
          created_at?: string
          detail?: Json
          id?: string
          kind: string
          model_id?: string | null
          provider?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          tier?: string | null
        }
        Update: {
          action_taken?: string | null
          call_site?: string | null
          created_at?: string
          detail?: Json
          id?: string
          kind?: string
          model_id?: string | null
          provider?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          tier?: string | null
        }
        Relationships: []
      }
      llm_models: {
        Row: {
          completion_price_per_m: number | null
          context_length: number | null
          created_at: string
          expiration_date: string | null
          first_seen_at: string
          input_modalities: string[]
          last_seen_at: string
          model_id: string
          name: string
          output_modalities: string[]
          prompt_price_per_m: number | null
          provider: string
          raw: Json
          retired_at: string | null
          supports_tools: boolean
          updated_at: string
        }
        Insert: {
          completion_price_per_m?: number | null
          context_length?: number | null
          created_at?: string
          expiration_date?: string | null
          first_seen_at?: string
          input_modalities?: string[]
          last_seen_at?: string
          model_id: string
          name: string
          output_modalities?: string[]
          prompt_price_per_m?: number | null
          provider: string
          raw?: Json
          retired_at?: string | null
          supports_tools?: boolean
          updated_at?: string
        }
        Update: {
          completion_price_per_m?: number | null
          context_length?: number | null
          created_at?: string
          expiration_date?: string | null
          first_seen_at?: string
          input_modalities?: string[]
          last_seen_at?: string
          model_id?: string
          name?: string
          output_modalities?: string[]
          prompt_price_per_m?: number | null
          provider?: string
          raw?: Json
          retired_at?: string | null
          supports_tools?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      llm_usage_events: {
        Row: {
          completion_tokens: number
          created_at: string
          credits_charged: number
          feature: string | null
          id: string
          idempotency_key: string
          metadata: Json
          model: string | null
          n8n_execution_id: string | null
          prompt_tokens: number
          provider: string | null
          total_tokens: number
          user_id: string | null
          workflow_id: string | null
          workflow_name: string | null
        }
        Insert: {
          completion_tokens?: number
          created_at?: string
          credits_charged?: number
          feature?: string | null
          id?: string
          idempotency_key: string
          metadata?: Json
          model?: string | null
          n8n_execution_id?: string | null
          prompt_tokens?: number
          provider?: string | null
          total_tokens?: number
          user_id?: string | null
          workflow_id?: string | null
          workflow_name?: string | null
        }
        Update: {
          completion_tokens?: number
          created_at?: string
          credits_charged?: number
          feature?: string | null
          id?: string
          idempotency_key?: string
          metadata?: Json
          model?: string | null
          n8n_execution_id?: string | null
          prompt_tokens?: number
          provider?: string | null
          total_tokens?: number
          user_id?: string | null
          workflow_id?: string | null
          workflow_name?: string | null
        }
        Relationships: []
      }
      mcp_api_tokens: {
        Row: {
          created_at: string
          expires_at: string | null
          id: string
          last_used_at: string | null
          name: string
          revoked_at: string | null
          token_hash: string
          token_prefix: string
          user_id: string
        }
        Insert: {
          created_at?: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          name: string
          revoked_at?: string | null
          token_hash: string
          token_prefix: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          token_hash?: string
          token_prefix?: string
          user_id?: string
        }
        Relationships: []
      }
      menerio_integration: {
        Row: {
          auto_sync: boolean
          created_at: string
          id: string
          is_active: boolean
          last_sync_at: string | null
          menerio_api_key: string | null
          menerio_api_key_secret_id: string | null
          menerio_base_url: string
          menerio_display_name: string | null
          sync_artifact_types: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          auto_sync?: boolean
          created_at?: string
          id?: string
          is_active?: boolean
          last_sync_at?: string | null
          menerio_api_key?: string | null
          menerio_api_key_secret_id?: string | null
          menerio_base_url: string
          menerio_display_name?: string | null
          sync_artifact_types?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_sync?: boolean
          created_at?: string
          id?: string
          is_active?: boolean
          last_sync_at?: string | null
          menerio_api_key?: string | null
          menerio_api_key_secret_id?: string | null
          menerio_base_url?: string
          menerio_display_name?: string | null
          sync_artifact_types?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      menerio_sync_queue: {
        Row: {
          artifact_id: string
          artifact_type: string
          claimed_at: string | null
          created_at: string
          error_message: string | null
          id: string
          next_attempt_at: string | null
          processed_at: string | null
          retry_count: number
          source: string
          status: string
          user_id: string
        }
        Insert: {
          artifact_id: string
          artifact_type: string
          claimed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          next_attempt_at?: string | null
          processed_at?: string | null
          retry_count?: number
          source?: string
          status?: string
          user_id: string
        }
        Update: {
          artifact_id?: string
          artifact_type?: string
          claimed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          next_attempt_at?: string | null
          processed_at?: string | null
          retry_count?: number
          source?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      moderation_events: {
        Row: {
          action: string
          category: string | null
          created_at: string
          flagged_content: string | null
          id: string
          item_id: string | null
          item_type: string
          matched_words: string[] | null
          result: string
          tier: string
          user_id: string
        }
        Insert: {
          action: string
          category?: string | null
          created_at?: string
          flagged_content?: string | null
          id?: string
          item_id?: string | null
          item_type: string
          matched_words?: string[] | null
          result?: string
          tier?: string
          user_id: string
        }
        Update: {
          action?: string
          category?: string | null
          created_at?: string
          flagged_content?: string | null
          id?: string
          item_id?: string | null
          item_type?: string
          matched_words?: string[] | null
          result?: string
          tier?: string
          user_id?: string
        }
        Relationships: []
      }
      moderation_review_queue: {
        Row: {
          ai_category: string | null
          ai_confidence: number | null
          ai_reason: string | null
          claimed_at: string | null
          content_snapshot: string
          created_at: string
          editor_id: string | null
          editors_mixed: boolean
          id: string
          item_id: string
          item_type: string
          retry_count: number
          reviewed_at: string | null
          status: string
          user_id: string
        }
        Insert: {
          ai_category?: string | null
          ai_confidence?: number | null
          ai_reason?: string | null
          claimed_at?: string | null
          content_snapshot: string
          created_at?: string
          editor_id?: string | null
          editors_mixed?: boolean
          id?: string
          item_id: string
          item_type: string
          retry_count?: number
          reviewed_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          ai_category?: string | null
          ai_confidence?: number | null
          ai_reason?: string | null
          claimed_at?: string | null
          content_snapshot?: string
          created_at?: string
          editor_id?: string | null
          editors_mixed?: boolean
          id?: string
          item_id?: string
          item_type?: string
          retry_count?: number
          reviewed_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "moderation_review_queue_editor_id_fkey"
            columns: ["editor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "moderation_review_queue_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_stopwords: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          id: string
          severity: string
          word: string
        }
        Insert: {
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          severity?: string
          word: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          severity?: string
          word?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string | null
          created_at: string | null
          display_name: string | null
          github: string | null
          github_branch: string | null
          github_folder: string | null
          github_last_synced_at: string | null
          github_repo: string | null
          github_sync_enabled: boolean | null
          id: string
          plan_source: string | null
          plan_type: string | null
          role: string | null
          twitter: string | null
          updated_at: string | null
          website: string | null
        }
        Insert: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string | null
          display_name?: string | null
          github?: string | null
          github_branch?: string | null
          github_folder?: string | null
          github_last_synced_at?: string | null
          github_repo?: string | null
          github_sync_enabled?: boolean | null
          id: string
          plan_source?: string | null
          plan_type?: string | null
          role?: string | null
          twitter?: string | null
          updated_at?: string | null
          website?: string | null
        }
        Update: {
          avatar_url?: string | null
          bio?: string | null
          created_at?: string | null
          display_name?: string | null
          github?: string | null
          github_branch?: string | null
          github_folder?: string | null
          github_last_synced_at?: string | null
          github_repo?: string | null
          github_sync_enabled?: boolean | null
          id?: string
          plan_source?: string | null
          plan_type?: string | null
          role?: string | null
          twitter?: string | null
          updated_at?: string | null
          website?: string | null
        }
        Relationships: []
      }
      prompt_coach_messages: {
        Row: {
          id: number
          message: Json
          session_id: string
          user_id: string
        }
        Insert: {
          id?: number
          message: Json
          session_id: string
          user_id?: string
        }
        Update: {
          id?: number
          message?: Json
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      prompt_copy_events: {
        Row: {
          copied_on: string
          prompt_id: string
          visitor_key: string
        }
        Insert: {
          copied_on?: string
          prompt_id: string
          visitor_key: string
        }
        Update: {
          copied_on?: string
          prompt_id?: string
          visitor_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "prompt_copy_events_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_copy_salts: {
        Row: {
          day: string
          salt: string
        }
        Insert: {
          day: string
          salt?: string
        }
        Update: {
          day?: string
          salt?: string
        }
        Relationships: []
      }
      prompt_kit_coach_messages: {
        Row: {
          id: number
          message: Json
          session_id: string
          user_id: string
        }
        Insert: {
          id?: number
          message: Json
          session_id: string
          user_id?: string
        }
        Update: {
          id?: number
          message?: Json
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      prompt_kit_pins: {
        Row: {
          created_at: string | null
          id: string
          prompt_kit_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          prompt_kit_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          prompt_kit_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prompt_kit_pins_prompt_kit_id_fkey"
            columns: ["prompt_kit_id"]
            isOneToOne: false
            referencedRelation: "prompt_kits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompt_kit_pins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_kit_reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          prompt_kit_id: string
          rating: number
          updated_at: string
          user_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          prompt_kit_id: string
          rating: number
          updated_at?: string
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          prompt_kit_id?: string
          rating?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prompt_kit_reviews_prompt_kit_id_fkey"
            columns: ["prompt_kit_id"]
            isOneToOne: false
            referencedRelation: "prompt_kits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompt_kit_reviews_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_kit_slug_redirects: {
        Row: {
          created_at: string
          id: string
          old_slug: string
          prompt_kit_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          old_slug: string
          prompt_kit_id: string
        }
        Update: {
          created_at?: string
          id?: string
          old_slug?: string
          prompt_kit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prompt_kit_slug_redirects_prompt_kit_id_fkey"
            columns: ["prompt_kit_id"]
            isOneToOne: false
            referencedRelation: "prompt_kits"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_kit_versions: {
        Row: {
          change_notes: string | null
          content: string
          created_at: string
          description: string | null
          id: string
          prompt_kit_id: string
          tags: string[] | null
          title: string
          version_number: number
        }
        Insert: {
          change_notes?: string | null
          content: string
          created_at?: string
          description?: string | null
          id?: string
          prompt_kit_id: string
          tags?: string[] | null
          title: string
          version_number?: number
        }
        Update: {
          change_notes?: string | null
          content?: string
          created_at?: string
          description?: string | null
          id?: string
          prompt_kit_id?: string
          tags?: string[] | null
          title?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "prompt_kit_versions_prompt_kit_id_fkey"
            columns: ["prompt_kit_id"]
            isOneToOne: false
            referencedRelation: "prompt_kits"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_kits: {
        Row: {
          author_id: string | null
          category: string | null
          content: string
          created_at: string | null
          description: string | null
          embedding: string | null
          embedding_attempts: number
          embedding_claimed_at: string | null
          embedding_error: string | null
          embedding_failed_at: string | null
          fts: unknown
          id: string
          language: string
          menerio_note_id: string | null
          menerio_synced: boolean
          menerio_synced_at: string | null
          published: boolean | null
          rating_avg: number | null
          rating_count: number | null
          slug: string | null
          tags: string[] | null
          team_id: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          author_id?: string | null
          category?: string | null
          content?: string
          created_at?: string | null
          description?: string | null
          embedding?: string | null
          embedding_attempts?: number
          embedding_claimed_at?: string | null
          embedding_error?: string | null
          embedding_failed_at?: string | null
          fts?: unknown
          id?: string
          language?: string
          menerio_note_id?: string | null
          menerio_synced?: boolean
          menerio_synced_at?: string | null
          published?: boolean | null
          rating_avg?: number | null
          rating_count?: number | null
          slug?: string | null
          tags?: string[] | null
          team_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          author_id?: string | null
          category?: string | null
          content?: string
          created_at?: string | null
          description?: string | null
          embedding?: string | null
          embedding_attempts?: number
          embedding_claimed_at?: string | null
          embedding_error?: string | null
          embedding_failed_at?: string | null
          fts?: unknown
          id?: string
          language?: string
          menerio_note_id?: string | null
          menerio_synced?: boolean
          menerio_synced_at?: string | null
          published?: boolean | null
          rating_avg?: number | null
          rating_count?: number | null
          slug?: string | null
          tags?: string[] | null
          team_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prompt_kits_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompt_kits_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_pins: {
        Row: {
          created_at: string | null
          id: string
          prompt_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          prompt_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          prompt_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prompt_pins_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompt_pins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          prompt_id: string
          rating: number
          updated_at: string
          user_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          prompt_id: string
          rating: number
          updated_at?: string
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          prompt_id?: string
          rating?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prompt_reviews_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompt_reviews_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_slug_redirects: {
        Row: {
          created_at: string
          id: string
          old_slug: string
          prompt_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          old_slug: string
          prompt_id: string
        }
        Update: {
          created_at?: string
          id?: string
          old_slug?: string
          prompt_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prompt_slug_redirects_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_versions: {
        Row: {
          change_notes: string | null
          content: string
          created_at: string
          description: string | null
          id: string
          prompt_id: string
          tags: string[] | null
          title: string
          version_number: number
        }
        Insert: {
          change_notes?: string | null
          content: string
          created_at?: string
          description?: string | null
          id?: string
          prompt_id: string
          tags?: string[] | null
          title: string
          version_number?: number
        }
        Update: {
          change_notes?: string | null
          content?: string
          created_at?: string
          description?: string | null
          id?: string
          prompt_id?: string
          tags?: string[] | null
          title?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "prompt_versions_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
        ]
      }
      prompts: {
        Row: {
          author_id: string | null
          category: string
          content: string
          copies_count: number | null
          created_at: string | null
          description: string
          embedding: string | null
          embedding_attempts: number
          embedding_claimed_at: string | null
          embedding_error: string | null
          embedding_failed_at: string | null
          example_output: string | null
          fts: unknown
          id: string
          is_public: boolean | null
          language: string
          menerio_note_id: string | null
          menerio_synced: boolean
          menerio_synced_at: string | null
          published_at: string | null
          rating_avg: number | null
          rating_count: number | null
          slug: string | null
          summary: string | null
          tags: string[] | null
          team_id: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          author_id?: string | null
          category: string
          content: string
          copies_count?: number | null
          created_at?: string | null
          description: string
          embedding?: string | null
          embedding_attempts?: number
          embedding_claimed_at?: string | null
          embedding_error?: string | null
          embedding_failed_at?: string | null
          example_output?: string | null
          fts?: unknown
          id?: string
          is_public?: boolean | null
          language?: string
          menerio_note_id?: string | null
          menerio_synced?: boolean
          menerio_synced_at?: string | null
          published_at?: string | null
          rating_avg?: number | null
          rating_count?: number | null
          slug?: string | null
          summary?: string | null
          tags?: string[] | null
          team_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          author_id?: string | null
          category?: string
          content?: string
          copies_count?: number | null
          created_at?: string | null
          description?: string
          embedding?: string | null
          embedding_attempts?: number
          embedding_claimed_at?: string | null
          embedding_error?: string | null
          embedding_failed_at?: string | null
          example_output?: string | null
          fts?: unknown
          id?: string
          is_public?: boolean | null
          language?: string
          menerio_note_id?: string | null
          menerio_synced?: boolean
          menerio_synced_at?: string | null
          published_at?: string | null
          rating_avg?: number | null
          rating_count?: number | null
          slug?: string | null
          summary?: string | null
          tags?: string[] | null
          team_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prompts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prompts_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      security_suite_lock: {
        Row: {
          acquired_at: string
          holder: string
          id: number
        }
        Insert: {
          acquired_at?: string
          holder: string
          id?: number
        }
        Update: {
          acquired_at?: string
          holder?: string
          id?: number
        }
        Relationships: []
      }
      skill_reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          rating: number
          skill_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          rating: number
          skill_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          rating?: number
          skill_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "skill_reviews_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skill_reviews_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      skill_versions: {
        Row: {
          change_notes: string | null
          content: string
          created_at: string
          description: string | null
          id: string
          skill_id: string
          tags: string[] | null
          title: string
          version_number: number
        }
        Insert: {
          change_notes?: string | null
          content: string
          created_at?: string
          description?: string | null
          id?: string
          skill_id: string
          tags?: string[] | null
          title: string
          version_number?: number
        }
        Update: {
          change_notes?: string | null
          content?: string
          created_at?: string
          description?: string | null
          id?: string
          skill_id?: string
          tags?: string[] | null
          title?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "skill_versions_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "skills"
            referencedColumns: ["id"]
          },
        ]
      }
      skills: {
        Row: {
          author_id: string | null
          category: string | null
          content: string
          created_at: string | null
          description: string | null
          embedding: string | null
          embedding_attempts: number
          embedding_claimed_at: string | null
          embedding_error: string | null
          embedding_failed_at: string | null
          fts: unknown
          id: string
          language: string
          menerio_note_id: string | null
          menerio_synced: boolean
          menerio_synced_at: string | null
          published: boolean | null
          rating_avg: number | null
          rating_count: number | null
          slug: string | null
          tags: string[] | null
          team_id: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          author_id?: string | null
          category?: string | null
          content: string
          created_at?: string | null
          description?: string | null
          embedding?: string | null
          embedding_attempts?: number
          embedding_claimed_at?: string | null
          embedding_error?: string | null
          embedding_failed_at?: string | null
          fts?: unknown
          id?: string
          language?: string
          menerio_note_id?: string | null
          menerio_synced?: boolean
          menerio_synced_at?: string | null
          published?: boolean | null
          rating_avg?: number | null
          rating_count?: number | null
          slug?: string | null
          tags?: string[] | null
          team_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          author_id?: string | null
          category?: string | null
          content?: string
          created_at?: string | null
          description?: string | null
          embedding?: string | null
          embedding_attempts?: number
          embedding_claimed_at?: string | null
          embedding_error?: string | null
          embedding_failed_at?: string | null
          fts?: unknown
          id?: string
          language?: string
          menerio_note_id?: string | null
          menerio_synced?: boolean
          menerio_synced_at?: string | null
          published?: boolean | null
          rating_avg?: number | null
          rating_count?: number | null
          slug?: string | null
          tags?: string[] | null
          team_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "skills_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "skills_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestions: {
        Row: {
          author_id: string
          base_content: string | null
          content: string
          created_at: string | null
          description: string | null
          id: string
          item_id: string
          item_type: string
          requested_changes: Json | null
          review_comment: string | null
          reviewer_id: string | null
          status: string | null
          title: string | null
          updated_at: string | null
        }
        Insert: {
          author_id: string
          base_content?: string | null
          content: string
          created_at?: string | null
          description?: string | null
          id?: string
          item_id: string
          item_type: string
          requested_changes?: Json | null
          review_comment?: string | null
          reviewer_id?: string | null
          status?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          author_id?: string
          base_content?: string | null
          content?: string
          created_at?: string | null
          description?: string | null
          id?: string
          item_id?: string
          item_type?: string
          requested_changes?: Json | null
          review_comment?: string | null
          reviewer_id?: string | null
          status?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suggestions_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "suggestions_reviewer_id_fkey"
            columns: ["reviewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_invites: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          role: string
          team_id: string
          token: string
          used_count: number
        }
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          role?: string
          team_id: string
          token?: string
          used_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          role?: string
          team_id?: string
          token?: string
          used_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "team_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_invites_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string | null
          id: string
          role: string
          team_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role: string
          team_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string | null
          github_branch: string | null
          github_folder: string | null
          github_last_synced_at: string | null
          github_repo: string | null
          id: string
          name: string
          owner_id: string
        }
        Insert: {
          created_at?: string | null
          github_branch?: string | null
          github_folder?: string | null
          github_last_synced_at?: string | null
          github_repo?: string | null
          id?: string
          name: string
          owner_id: string
        }
        Update: {
          created_at?: string | null
          github_branch?: string | null
          github_folder?: string | null
          github_last_synced_at?: string | null
          github_repo?: string | null
          id?: string
          name?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teams_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_credentials: {
        Row: {
          created_at: string
          credential_secret_id: string | null
          credential_type: string
          credential_value: string | null
          id: string
          team_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          credential_secret_id?: string | null
          credential_type: string
          credential_value?: string | null
          id?: string
          team_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credential_secret_id?: string | null
          credential_type?: string
          credential_value?: string | null
          id?: string
          team_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_credentials_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_saved_prompts: {
        Row: {
          created_at: string | null
          id: string
          prompt_id: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          prompt_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          prompt_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_saved_prompts_prompt_id_fkey"
            columns: ["prompt_id"]
            isOneToOne: false
            referencedRelation: "prompts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_saved_prompts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_suspensions: {
        Row: {
          created_at: string
          id: string
          strike_count: number
          suspended: boolean
          suspended_at: string | null
          suspended_until: string | null
          suspension_reason: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          strike_count?: number
          suspended?: boolean
          suspended_at?: string | null
          suspended_until?: string | null
          suspension_reason?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          strike_count?: number
          suspended?: boolean
          suspended_at?: string | null
          suspended_until?: string | null
          suspension_reason?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      workflow_reviews: {
        Row: {
          comment: string | null
          created_at: string
          id: string
          rating: number
          updated_at: string
          user_id: string
          workflow_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          id?: string
          rating: number
          updated_at?: string
          user_id: string
          workflow_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          id?: string
          rating?: number
          updated_at?: string
          user_id?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflow_reviews_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_reviews_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_versions: {
        Row: {
          change_notes: string | null
          content: string
          created_at: string
          description: string | null
          id: string
          tags: string[] | null
          title: string
          version_number: number
          workflow_id: string
        }
        Insert: {
          change_notes?: string | null
          content: string
          created_at?: string
          description?: string | null
          id?: string
          tags?: string[] | null
          title: string
          version_number?: number
          workflow_id: string
        }
        Update: {
          change_notes?: string | null
          content?: string
          created_at?: string
          description?: string | null
          id?: string
          tags?: string[] | null
          title?: string
          version_number?: number
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflow_versions_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      workflows: {
        Row: {
          author_id: string | null
          category: string | null
          content: string | null
          created_at: string | null
          description: string | null
          embedding: string | null
          embedding_attempts: number
          embedding_claimed_at: string | null
          embedding_error: string | null
          embedding_failed_at: string | null
          filename: string | null
          fts: unknown
          id: string
          json: Json
          language: string
          menerio_note_id: string | null
          menerio_synced: boolean
          menerio_synced_at: string | null
          published: boolean | null
          rating_avg: number | null
          rating_count: number | null
          scope: string | null
          slug: string | null
          tags: string[] | null
          team_id: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          author_id?: string | null
          category?: string | null
          content?: string | null
          created_at?: string | null
          description?: string | null
          embedding?: string | null
          embedding_attempts?: number
          embedding_claimed_at?: string | null
          embedding_error?: string | null
          embedding_failed_at?: string | null
          filename?: string | null
          fts?: unknown
          id?: string
          json?: Json
          language?: string
          menerio_note_id?: string | null
          menerio_synced?: boolean
          menerio_synced_at?: string | null
          published?: boolean | null
          rating_avg?: number | null
          rating_count?: number | null
          scope?: string | null
          slug?: string | null
          tags?: string[] | null
          team_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          author_id?: string | null
          category?: string | null
          content?: string | null
          created_at?: string | null
          description?: string | null
          embedding?: string | null
          embedding_attempts?: number
          embedding_claimed_at?: string | null
          embedding_error?: string | null
          embedding_failed_at?: string | null
          filename?: string | null
          fts?: unknown
          id?: string
          json?: Json
          language?: string
          menerio_note_id?: string | null
          menerio_synced?: boolean
          menerio_synced_at?: string | null
          published?: boolean | null
          rating_avg?: number | null
          rating_count?: number | null
          scope?: string | null
          slug?: string | null
          tags?: string[] | null
          team_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "workflows_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflows_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_ai_allowance_current: {
        Row: {
          created_at: string | null
          credits_granted: number | null
          credits_used: number | null
          id: string | null
          metadata: Json | null
          period_end: string | null
          period_start: string | null
          remaining_credits: number | null
          remaining_tokens: number | null
          source: string | null
          tokens_granted: number | null
          tokens_per_credit: number | null
          tokens_used: number | null
          updated_at: string | null
          user_id: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      active_creators_last_7_days: { Args: never; Returns: number }
      admin_adjust_allowance: {
        Args: {
          p_allowance_id: string
          p_granted_delta: number
          p_used_delta: number
          p_via: string
        }
        Returns: {
          new_tokens_granted: number
          new_tokens_used: number
          previous_tokens_granted: number
          previous_tokens_used: number
        }[]
      }
      admin_llm_usage_summary: {
        Args: { p_since?: string }
        Returns: {
          call_site: string
          caller_role: string
          caller_users: number
          calls: number
          completion_tokens: number
          config_source: string
          credits: number
          is_machine: boolean
          last_call_at: string
          prompt_tokens: number
          site_caller_users: number
          users: number
        }[]
      }
      check_signup_allowed: { Args: never; Returns: Json }
      claim_github_sync_queue: {
        Args: {
          batch_size?: number
          max_attempts?: number
          stale_after?: string
        }
        Returns: {
          artifact_id: string
          artifact_type: string
          attempts: number
          claimed_at: string | null
          created_at: string
          id: string
          last_error: string | null
          next_attempt_at: string | null
          operation: string
          owner_user_id: string | null
          payload: Json
          status: string
          team_id: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "github_sync_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_menerio_sync_queue: {
        Args: { batch_size?: number; stale_after?: string }
        Returns: {
          artifact_id: string
          artifact_type: string
          created_at: string
          id: string
          retry_count: number
          source: string
          status: string
          user_id: string
        }[]
      }
      claim_moderation_review_queue: {
        Args: { batch_size?: number; stale_after?: string }
        Returns: {
          content_snapshot: string
          editor_id: string
          editors_mixed: boolean
          id: string
          item_id: string
          item_type: string
          retry_count: number
          user_id: string
        }[]
      }
      detach_llm_usage_ledger: { Args: { p_user_id: string }; Returns: number }
      enqueue_github_sync: {
        Args: {
          p_artifact_id: string
          p_artifact_type: string
          p_operation: string
          p_owner_user_id: string
          p_payload?: Json
          p_team_id: string
        }
        Returns: undefined
      }
      enqueue_github_sync_move: {
        Args: {
          p_artifact_id: string
          p_artifact_type: string
          p_new_author: string
          p_new_team: string
          p_old_author: string
          p_old_slug: string
          p_old_team: string
          p_old_title: string
        }
        Returns: undefined
      }
      ensure_ai_allowance: {
        Args: {
          _created_by?: string
          _force_tokens?: number
          _period_end?: string
          _period_start?: string
          _skip_rollover?: boolean
          _source?: string
          _user_id: string
        }
        Returns: {
          created: boolean
          id: string
          metadata: Json
          period_end: string
          period_start: string
          source: string
          tokens_granted: number
          tokens_used: number
          user_id: string
        }[]
      }
      fail_menerio_sync_queue_row: {
        Args: { p_error: string; p_id: string }
        Returns: undefined
      }
      generate_slug: { Args: { title: string }; Returns: string }
      generate_unique_slug: {
        Args: { p_exclude_id?: string; p_table: string; p_title: string }
        Returns: string
      }
      get_my_github_settings: {
        Args: never
        Returns: {
          github_branch: string
          github_folder: string
          github_last_synced_at: string
          github_repo: string
          github_sync_enabled: boolean
        }[]
      }
      get_my_plan: {
        Args: never
        Returns: {
          plan_source: string
          plan_type: string
          role: string
        }[]
      }
      get_similar_prompt_kits: {
        Args: { match_limit?: number; target_id: string }
        Returns: {
          author_id: string
          description: string
          id: string
          similarity: number
          slug: string
          tags: string[]
          team_id: string
          title: string
        }[]
      }
      get_similar_prompts: {
        Args: { match_limit?: number; target_id: string }
        Returns: {
          author_id: string
          category: string
          copies_count: number
          description: string
          id: string
          rating_avg: number
          rating_count: number
          similarity: number
          slug: string
          tags: string[]
          team_id: string
          title: string
        }[]
      }
      get_similar_skills: {
        Args: { match_limit?: number; target_id: string }
        Returns: {
          author_id: string
          description: string
          id: string
          similarity: number
          slug: string
          tags: string[]
          team_id: string
          title: string
        }[]
      }
      get_similar_workflows: {
        Args: { match_limit?: number; target_id: string }
        Returns: {
          author_id: string
          description: string
          id: string
          similarity: number
          slug: string
          tags: string[]
          team_id: string
          title: string
        }[]
      }
      get_team_invite_preview: {
        Args: { p_token: string }
        Returns: {
          already_member: boolean
          expires_at: string
          invited_by: string
          role: string
          team_name: string
        }[]
      }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hook_before_user_created: { Args: { event: Json }; Returns: Json }
      increment_user_strike: {
        Args: { p_threshold?: number; p_user_id: string }
        Returns: {
          strike_count: number
          suspended: boolean
        }[]
      }
      internal_job_headers: { Args: never; Returns: Json }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_item_owner: {
        Args: { p_item_id: string; p_item_type: string; p_user_id: string }
        Returns: boolean
      }
      is_item_public: {
        Args: { p_item_id: string; p_item_type: string }
        Returns: boolean
      }
      is_premium_user: { Args: { _user_id: string }; Returns: boolean }
      is_premium_user_unchecked: {
        Args: { _user_id: string }
        Returns: boolean
      }
      is_team_admin_or_owner: {
        Args: { p_team_id: string; p_user_id: string }
        Returns: boolean
      }
      is_team_member: {
        Args: { p_team_id: string; p_user_id: string }
        Returns: boolean
      }
      is_team_member_for_item: {
        Args: { p_item_id: string; p_item_type: string; p_user_id: string }
        Returns: boolean
      }
      is_team_owner: {
        Args: { p_team_id: string; p_user_id: string }
        Returns: boolean
      }
      leave_team: { Args: { p_team_id: string }; Returns: undefined }
      lookup_mcp_token: { Args: { p_token_hash: string }; Returns: string }
      provision_ai_allowance: { Args: { _user_id: string }; Returns: undefined }
      read_menerio_api_key: { Args: { p_user_id: string }; Returns: string }
      read_user_credential: {
        Args: { _credential_type: string; _team_id?: string; _user_id?: string }
        Returns: string
      }
      record_embedding_failure: {
        Args: {
          p_counts?: boolean
          p_error: string
          p_item_id: string
          p_item_type: string
        }
        Returns: number
      }
      record_llm_usage: {
        Args: {
          p_completion_tokens: number
          p_feature: string
          p_idempotency_key: string
          p_metadata?: Json
          p_model: string
          p_period_id?: string
          p_prompt_tokens: number
          p_provider: string
          p_reserved_tokens?: number
          p_total_tokens: number
          p_user_id: string
        }
        Returns: undefined
      }
      record_prompt_copy: { Args: { p_prompt_id: string }; Returns: undefined }
      redeem_team_invite: {
        Args: { p_token: string }
        Returns: {
          team_id: string
          team_name: string
        }[]
      }
      release_llm_credits: {
        Args: { p_period_id?: string; p_tokens: number; p_user_id: string }
        Returns: undefined
      }
      reserve_llm_credits: {
        Args: { p_tokens: number; p_user_id: string }
        Returns: boolean
      }
      reserve_llm_credits_in_period: {
        Args: { p_tokens: number; p_user_id: string }
        Returns: string
      }
      search_prompt_kits_semantic: {
        Args: {
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          author_id: string
          content: string
          created_at: string
          description: string
          id: string
          published: boolean
          similarity: number
          tags: string[]
          title: string
        }[]
      }
      search_prompts_semantic: {
        Args: {
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          author_id: string
          category: string
          content: string
          copies_count: number
          created_at: string
          description: string
          id: string
          is_public: boolean
          rating_avg: number
          rating_count: number
          similarity: number
          tags: string[]
          title: string
        }[]
      }
      search_skills_semantic: {
        Args: {
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          author_id: string
          content: string
          created_at: string
          description: string
          id: string
          published: boolean
          similarity: number
          tags: string[]
          title: string
        }[]
      }
      search_workflows_semantic: {
        Args: {
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          author_id: string
          created_at: string
          description: string
          id: string
          published: boolean
          similarity: number
          tags: string[]
          title: string
          workflow_json: Json
        }[]
      }
      security_invariants: {
        Args: never
        Returns: {
          detail: string
          kind: string
          name: string
        }[]
      }
      security_invariants_scope: {
        Args: never
        Returns: {
          public_tables: number
          public_views: number
          security_definer_functions: number
        }[]
      }
      store_service_role_key: { Args: { p_key: string }; Returns: Json }
      tokens_per_credit: { Args: never; Returns: number }
      update_embedding: {
        Args: { p_embedding: string; p_item_id: string; p_item_type: string }
        Returns: undefined
      }
      update_prompt_kit_slug: {
        Args: {
          p_new_slug: string
          p_prompt_kit_id: string
          p_user_id?: string
        }
        Returns: Json
      }
      update_prompt_slug: {
        Args: { p_new_slug: string; p_prompt_id: string; p_user_id?: string }
        Returns: Json
      }
    }
    Enums: {
      app_role: "free" | "premium" | "premium_gift" | "admin"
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
    Enums: {
      app_role: ["free", "premium", "premium_gift", "admin"],
    },
  },
} as const
