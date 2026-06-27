# add-category-field.ps1
# Sozdaet single-select pole "Category" na doske ezl-sandbox so vsemi 12 opciyami.
# Zapusk:  .\add-category-field.ps1
$env:HTTPS_PROXY="http://127.0.0.1:10809"
$env:HTTP_PROXY="http://127.0.0.1:10809"

$projectId = "PVT_kwHOAkMZF84BblRz"

# 12 opcij: code razbit na 3 podtipa + 9 ostalnyh kategorij.
# Cveta GitHub: GRAY BLUE GREEN YELLOW ORANGE RED PINK PURPLE
$options = @(
  '{name:"code:fr",color:BLUE,description:"Novaya ficha"}',
  '{name:"code:bug",color:ORANGE,description:"Pochinka defekta"}',
  '{name:"code:hotfix",color:RED,description:"Srochnyj fiks"}',
  '{name:"infra",color:PURPLE,description:"CI/CD, deploy, infra"}',
  '{name:"security",color:RED,description:"Audit, uyazvimosti"}',
  '{name:"design",color:PINK,description:"UX/UI, dizajn-sistema"}',
  '{name:"docs",color:GRAY,description:"Dokumentaciya"}',
  '{name:"product",color:GREEN,description:"PRD, prioritety"}',
  '{name:"finance",color:GREEN,description:"ROI, byudzhet"}',
  '{name:"management",color:BLUE,description:"Beklog, koordinaciya"}',
  '{name:"support",color:YELLOW,description:"Tikety, incidenty"}',
  '{name:"analytics",color:PURPLE,description:"Dannye, vizualizaciya"}'
) -join ","

$query = @"
mutation {
  createProjectV2Field(input:{
    projectId:"$projectId"
    dataType:SINGLE_SELECT
    name:"Category"
    singleSelectOptions:[$options]
  }){
    projectV2Field { ... on ProjectV2SingleSelectField { id name options { id name } } }
  }
}
"@

gh api graphql -f query=$query
