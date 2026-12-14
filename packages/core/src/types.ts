export type LocaleCode = "en" | "ml";

export type SourceTier =
  | "A_official_kpsc"
  | "B_textbook"
  | "C_kerala_govt"
  | "D_statute"
  | "E_central_govt"
  | "F_secondary";

export type WorkflowState =
  | "draft"
  | "source_check"
  | "reviewer_approval"
  | "published"
  | "unverified";

export type RoleName = "public" | "member" | "contributor" | "reviewer" | "admin";

export type CancelledQuestionPolicy =
  | "exclude_and_rescale"
  | "exclude_reduce_max_marks"
  | "award_full_marks";

export interface BilingualText {
  en: string;
  ml: string;
}

export interface OptionalBilingualText {
  en?: string;
  ml?: string;
}

export interface ExpiryInfo {
  is_time_sensitive: boolean;
  review_after?: string;
  expires_at?: string;
  status: "fresh" | "due_for_review" | "expired";
}

export interface CitationLocation {
  textbook_id?: string;
  chapter_no?: number;
  chapter_title?: string;
  page_from?: number;
  page_to?: number;
  document_section?: string;
  article_or_clause?: string;
  page_number?: number;
}

export interface Citation {
  citation_id: string;
  source_id: string;
  source_tier: SourceTier;
  is_secondary?: boolean;
  url: string;
  accessed_at: string;
  last_verified: string;
  expiry?: ExpiryInfo;
  quote_snippet?: string;
  location: CitationLocation;
}

export interface SourceDocument {
  source_id: string;
  source_tier: SourceTier;
  kind: string;
  title: Partial<BilingualText>;
  publisher: string;
  url: string;
  publication_year?: number;
  accessed_at: string;
  last_verified: string;
  expiry?: ExpiryInfo;
  object_storage_key?: string;
  sha256?: string;
  special_topic_tags?: string[];
  gdrive_file_id?: string;
  gdrive_url?: string;
  verified_status: "verified" | "pending_review" | "unverified" | "deprecated";
  notes?: string;
}

export interface SourceHierarchyConfig {
  version: string;
  tiers: Array<{
    id: SourceTier;
    rank: number;
    label_en: string;
    label_ml: string;
    description: string;
    trusted_domains: string[];
    flag_secondary: boolean;
  }>;
  staleness_policy: {
    current_affairs_review_days: number;
    current_affairs_expiry_days: number;
    statistics_review_days: number;
    statistics_expiry_days: number;
    static_fact_review_days: number;
  };
  publication_rules: {
    require_citation_for_every_fact: boolean;
    require_citation_for_every_mcq: boolean;
    quarantine_queue_path: string;
  };
}

export interface LessonFact {
  fact_id: string;
  label: BilingualText;
  detail: BilingualText;
  citation_ids: string[];
  is_time_sensitive?: boolean;
}

export interface PracticeMcq {
  mcq_id: string;
  stem: BilingualText;
  options: Record<"A" | "B" | "C" | "D", BilingualText>;
  correct_option: "A" | "B" | "C" | "D";
  explanation: BilingualText;
  citation_ids: string[];
  option_citations?: Partial<Record<"A" | "B" | "C" | "D", string[]>>;
  difficulty?: "easy" | "medium" | "hard";
  last_appeared_year?: number | null;
  self_audited?: boolean;
  confidence?: "verified" | "unverified" | "quarantined";
}

export interface LessonFlashcard {
  card_id: string;
  front: BilingualText;
  back: BilingualText;
  citation_ids: string[];
  sm2_defaults?: {
    ease_factor?: number;
    interval_days?: number;
    repetitions?: number;
  };
}

export interface LessonDocument {
  lesson_id: string;
  module_id: string;
  topic_id: string;
  title: BilingualText;
  estimated_read_minutes: number;
  workflow_state: WorkflowState;
  last_verified: string;
  verified_by?: string;
  verified_at?: string;
  expiry?: ExpiryInfo;
  reviewer_signoff?: {
    reviewer_id: string;
    signed_at: string;
    notes?: string;
  };
  must_know_summary: {
    en: string[];
    ml: string[];
  };
  key_facts_table: LessonFact[];
  mnemonics: Array<{
    target_concept: BilingualText;
    hook: BilingualText;
  }>;
  asked_before_refs: Array<{
    question_id: string;
    exam_id: string;
    year: number;
    final_answer: "A" | "B" | "C" | "D" | "CANCELLED";
    key_status: "unchanged" | "changed" | "cancelled";
  }>;
  practice_mcqs: PracticeMcq[];
  flashcards?: LessonFlashcard[];
  citations: Citation[];
}

export interface ModuleDocument {
  module_id: string;
  layer: "layer1_core" | "layer1_special_topic" | "layer3_technical_optional";
  category: string;
  title: BilingualText;
  description?: BilingualText;
  special_reference_source_ids?: string[];
  topics: Array<{
    topic_id: string;
    parent_topic_id?: string;
    title: BilingualText;
    order: number;
    lesson_ids?: string[];
    default_textbook_refs?: Array<{
      textbook_id: string;
      chapter_no: number;
      chapter_title?: string;
      page_from: number;
      page_to: number;
      line_anchor?: string;
    }>;
  }>;
}

export type ScoringConfig =
  | {
      status: "unconfirmed";
      notes?: string;
    }
  | {
      status: "confirmed";
      marks_per_question: number;
      duration_minutes?: number;
      negative_marking: {
        enabled: boolean;
        penalty_per_wrong: number;
        penalty_fraction_label: string;
      };
      cancelled_question_policy: CancelledQuestionPolicy;
      rounding_precision: number;
    };

export type ExamPatternConfig =
  | {
      status: "unconfirmed";
      notes?: string;
    }
  | {
      status: "confirmed";
      total_questions: number;
      total_marks: number;
      duration_minutes: number;
      medium_options: string[];
      sections: Array<{
        section_id: string;
        title: BilingualText;
        question_count: number;
        marks: number;
        module_ids?: string[];
      }>;
    };

export interface TextbookChapter {
  chapter_no: number;
  title: Partial<BilingualText>;
  page_start: number;
  page_end: number;
}

export interface TextbookPage {
  page_no: number;
  chapter_no?: number;
  text_nfc: string;
  extraction_method: "pdf_text" | "ocr_tesseract" | "manual_corrected";
  legacy_font_detected: boolean;
  ocr_confidence: number;
  review_status: "pending" | "verified" | "flagged";
}

export interface TextbookDocument {
  textbook_id: string;
  source_id: string;
  board: "scert_kerala" | "ncert" | "prescribed_syllabus_text";
  class_level: number | "higher";
  subject: BilingualText;
  part?: string;
  medium: LocaleCode;
  edition_year: number;
  object_storage_key?: string;
  gdrive_file_id?: string;
  gdrive_url?: string;
  sha256?: string;
  total_pages?: number;
  chapters: TextbookChapter[];
  pages?: TextbookPage[];
}

export interface ExamConfig {
  exam_id: string;
  title: BilingualText;
  syllabus_source: "pending" | "official_pdf";
  expected_pdf_filename?: string;
  category_numbers: string[];
  level: string;
  volume_tier: "tier1_high" | "tier2_medium" | "tier3_specialized";
  stages: string[];
  pattern: ExamPatternConfig;
  scoring: ScoringConfig;
  syllabus_source_ids: string[];
  syllabus_units: Array<{
    unit_id: string;
    title: BilingualText;
    marks_weight: number;
    lines: Array<{
      syllabus_line_id: string;
      text: BilingualText;
      topic_ids: string[];
      lesson_ids?: string[];
      textbook_refs?: Array<{
        textbook_id: string;
        chapter_no: number;
        chapter_title?: string;
        page_from: number;
        page_to: number;
        line_anchor?: string;
      }>;
    }>;
  }>;
}

export interface QuestionPaper {
  paper_id: string;
  exam_ids: string[];
  category_numbers: string[];
  year: number;
  exam_date: string;
  question_paper_code: string;
  series_variants: Array<"A" | "B" | "C" | "D">;
  medium?: "ml" | "en" | "bilingual";
  sources: {
    paper_source_id: string;
    provisional_key_source_id?: string;
    final_key_source_id: string;
  };
  summary: {
    total_questions: number;
    changed_count: number;
    cancelled_count: number;
  };
  questions: Array<{
    question_id: string;
    canonical_group_id?: string;
    number_by_series: Record<string, number>;
    stem: OptionalBilingualText;
    options: {
      A: OptionalBilingualText;
      B: OptionalBilingualText;
      C: OptionalBilingualText;
      D: OptionalBilingualText;
    };
    provisional_answer?: "A" | "B" | "C" | "D" | null;
    final_answer: "A" | "B" | "C" | "D" | "CANCELLED";
    key_status: "unchanged" | "changed" | "cancelled";
    key_change_note?: string;
    topic_ids: string[];
    textbook_refs?: Array<{
      textbook_id: string;
      chapter_no: number;
      chapter_title?: string;
      page_from: number;
      page_to: number;
      line_anchor?: string;
    }>;
    direct_from_textbook: boolean;
    textbook_match_excerpt?: string;
    explanation?: OptionalBilingualText;
    distractor_notes?: Partial<Record<"A" | "B" | "C" | "D", OptionalBilingualText>>;
    repeat_count?: number;
    repeated_in?: Array<{
      paper_id: string;
      question_paper_code: string;
      year: number;
    }>;
    parse_confidence: number;
    review_status: "pending" | "verified" | "flagged";
  }>;
}

export interface AccessRulesConfig {
  version: string;
  disclaimer: {
    required_on_all_pages: boolean;
    text_en: string;
    text_ml: string;
  };
  roles: Record<
    RoleName,
    {
      inherits: RoleName[];
      description: string;
      permissions: string[];
    }
  >;
  route_gates: Array<{
    pattern: string;
    required_permission: string;
    surface: "api" | "web";
  }>;
  default_policy: {
    deny_unmatched_api: true;
    allow_unmatched_public_web: boolean;
  };
  workflow: {
    states: WorkflowState[];
    transitions: Array<{
      from: WorkflowState;
      to: WorkflowState;
      allowed_roles: RoleName[];
      require_citations: boolean;
      require_reviewer_signoff: boolean;
    }>;
  };
  auth: {
    method: "invite_code_scrypt_cookie";
    invite_code_pattern: string;
    session_cookie_name: string;
    session_ttl_days: number;
    password_hash_algorithm: "scrypt";
    recovery_code_enabled: boolean;
    waitlist_enabled: boolean;
    optional_smtp_magic_link: boolean;
  };
}

export interface ReviewItem {
  item_id: string;
  queue_type:
    | "unverified_citation"
    | "ocr_error"
    | "low_confidence_parse"
    | "key_mismatch"
    | "draft_submission"
    | "stale_fact"
    | "user_error_report";
  entity_type: "lesson" | "question" | "textbook_page" | "source" | "exam_config";
  entity_id: string;
  status: "open" | "in_review" | "resolved" | "rejected";
  reason: string;
  details?: Record<string, unknown>;
  reported_by?: string;
  assigned_reviewer_id?: string;
  resolved_at?: string;
  resolution_note?: string;
  created_at: string;
}
