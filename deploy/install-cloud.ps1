param(
  [Parameter(Mandatory=$true)][string]$ProjectId,
  [Parameter(Mandatory=$true)][string]$BucketName,
  [string]$Region = 'asia-east1'
)

$ErrorActionPreference = 'Stop'
$serviceAccount = "us-stock-simulator-runner@$ProjectId.iam.gserviceaccount.com"
$image = "$Region-docker.pkg.dev/$ProjectId/us-stock-simulator/us-stock-simulator:latest"

Write-Host 'This script creates only resources prefixed us-stock-simulator.'
gcloud config set project $ProjectId
gcloud services enable run.googleapis.com cloudscheduler.googleapis.com firestore.googleapis.com storage.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com
gcloud artifacts repositories describe us-stock-simulator --location $Region 2>$null
if ($LASTEXITCODE -ne 0) { gcloud artifacts repositories create us-stock-simulator --repository-format docker --location $Region }
gcloud iam service-accounts describe $serviceAccount 2>$null
if ($LASTEXITCODE -ne 0) { gcloud iam service-accounts create us-stock-simulator-runner --display-name 'US Stock Simulator Runner' }
gcloud storage buckets describe "gs://$BucketName" 2>$null
if ($LASTEXITCODE -ne 0) { gcloud storage buckets create "gs://$BucketName" --location $Region --uniform-bucket-level-access }

Write-Host 'Build and deployment remain manual until bootstrap-account.json is freshly confirmed.'
Write-Host "Expected image: $image"
