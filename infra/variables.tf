variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "app_name" {
  type    = string
  default = "workspace-dashboard"
}

variable "github_repository" {
  description = "Full HTTPS URL of the repo, e.g. https://github.com/OWNER/REPO"
  type        = string
}

variable "github_branch" {
  type    = string
  default = "main"
}

variable "github_token" {
  description = "GitHub personal access token Amplify uses to read the repo and create its webhook. Pass via TF_VAR_github_token, never commit it."
  type        = string
  sensitive   = true
}

variable "supabase_url" {
  type = string
}

variable "supabase_anon_key" {
  description = "The public ANON key only. Never the service-role key."
  type        = string
  sensitive   = true
}

variable "basic_auth" {
  description = "Optional 'username:password' to put basic auth in front of the whole site. null = public."
  type        = string
  default     = null
  sensitive   = true
}
