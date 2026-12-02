terraform {
  required_version = ">= 1.5"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
  }

  # Recommended: an S3 backend (encrypted bucket, versioning on) instead of local state.
  # Uncomment and fill in:
  # backend "s3" {
  #   bucket  = "YOUR-STATE-BUCKET"
  #   key     = "workspace-dashboard/terraform.tfstate"
  #   region  = "us-east-1"
  #   encrypt = true
  # }
}

provider "aws" {
  region = var.aws_region
}
