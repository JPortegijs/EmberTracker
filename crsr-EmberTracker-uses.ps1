$j = Get-Content crates/ember-save/catalog/catalog.json -Raw | ConvertFrom-Json
$uses = @{}
foreach ($r in $j.recipes) { foreach ($i in $r.inputs) { $uses[[string]$i[0]] = 1 + [int]$uses[[string]$i[0]] } }
$names = "Foliage", "Moss", "Luminous Growth", "Underwater Luminous Growth", "Blackmire Bark", "Blackmire Heartwood", "Mushroom Flesh", "Indigo Plant", "Shroud Wood"
foreach ($row in $j.knowledge) {
  if ($row[1] -eq "i" -and $names -contains $row[4]) {
    "{0,-28} {1,-55} cat={2,-12} usedIn(id)={3} usedIn(f2)={4}" -f $row[4], $row[5], $row[3], [int]$uses[[string]$row[0]], [int]$uses[[string]$row[2]]
  }
}
"--- name collisions across categories (non-limited-ish) ---"
$byName = $j.knowledge | Where-Object { $_[1] -eq "i" } | Group-Object { $_[4] }
$byName | Where-Object { ($_.Group | ForEach-Object { $_[3] } | Sort-Object -Unique).Count -gt 1 } | ForEach-Object {
  "{0}: {1}" -f $_.Name, (($_.Group | ForEach-Object { "$($_[3])/$($_[5])" }) -join ", ")
}
