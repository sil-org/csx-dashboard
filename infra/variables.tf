variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "app_name" {
  type    = string
  default = "workspace-dashboard"
}

variable "github_branch" {
  type    = string
  default = "main"
}

variable "supabase_url" {
  type = string
}

variable "supabase_anon_key" {
  description = "The public ANON key only. Never the service-role key."
  type        = string
  sensitive   = true
}

variable "sso_provider_id" {
  description = "Supabase SSO provider ID the dashboard signs in with (not secret)."
  type        = string
}
