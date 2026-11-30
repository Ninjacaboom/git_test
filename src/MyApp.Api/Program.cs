using MyApp.Api.Models;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi(); // OpenAPI spec at /openapi/v1.json
}

// Game reference data (materials, resources, recipes), loaded once from the Data folder.
var bank = DataBank.Load(Path.Combine(app.Environment.ContentRootPath, "Data"));

app.MapGet("/api/materials", () => bank.Materials);

app.MapGet("/api/resources", () => bank.Resources);

app.MapGet("/api/recipe-types", () => bank.RecipeTypes());

// Example: /api/recipes?search=aves&type=Char_Armor_Torso&weight=heavy,medium&includeSkins=false
app.MapGet("/api/recipes", (string? search, string? type, bool? includeSkins, string? weight, string? ammo) =>
    bank.Search(search, type, includeSkins ?? true, weight, ammo));

app.MapGet("/api/recipes/{id}", (string id) =>
    bank.GetRecipe(id) is { } recipe ? Results.Ok(recipe) : Results.NotFound());

// Body: { "qualities": { "SHELL": 800, "COOLANT": 650 } }  (slot name -> quality 0-1000).
// Slots left out count as 500 (baseline). Returns the combined effect on each stat.
app.MapPost("/api/recipes/{id}/stats", (string id, StatsRequest request) =>
{
    if (bank.GetRecipe(id) is not { } recipe) return Results.NotFound();

    var qualities = request.Qualities ?? new Dictionary<string, int>();
    var unknown = qualities.Keys.Where(k => recipe.Slots.All(s => s.Name != k)).ToList();
    if (unknown.Count > 0)
    {
        return Results.BadRequest(new { error = $"Unknown slot(s): {string.Join(", ", unknown)}" });
    }

    return Results.Ok(QualityMath.RecipeEffects(recipe, qualities));
});

// ---- Stand-in members and squadrons (the NOVA portal will supply these later) ----
app.MapGet("/api/members", () => Org.Members);
app.MapGet("/api/squadrons", () => Org.Squadrons);

// ---- Stock lots: crafted items owned by a member or a squadron ----
// Saved to App_Data/lots.json next to the program.
var lots = new LotStore(Path.Combine(app.Environment.ContentRootPath, "App_Data", "lots.json"));

// Example: /api/lots?stage=Public&ownerKind=squadron&ownerId=901st&recipeId=...
app.MapGet("/api/lots", (string? stage, string? ownerKind, string? ownerId, string? recipeId) =>
    lots.List(stage, ownerKind, ownerId, recipeId));

app.MapGet("/api/lots/{id}", (string id) =>
    lots.Get(id) is { } lot ? Results.Ok(lot) : Results.NotFound());

// Body: { "recipeId": "...", "quality": 750, "quantity": 1, "madeByMemberId": "m-ash",
//         "forSquadron": true, "priceAuec": 12000, "kind": "WTS" }
// For an item that is not in the catalogue, leave recipeId out and send "customName" and "category"
// (one of CustomCategories.All) instead; for a crafted item you can also send "slotQualities" (slot name -> quality); "quality" is optional then. "notes" is optional for any post.
// kind: WTS (selling), WTB (buying: quality is the minimum, price the most you will pay),
//       WTT (trading: also send "wanted", what you want in exchange).
app.MapPost("/api/lots", (NewLot input) =>
{
    if (Org.FindMember(input.MadeByMemberId) is not { } member)
        return Results.BadRequest(new { error = "Unknown member." });
    if (input.Quality is < 0 or > 1000)
        return Results.BadRequest(new { error = "Quality must be 0-1000." });
    if (input.Quantity < 1)
        return Results.BadRequest(new { error = "Quantity must be at least 1." });
    if (input.ForSquadron && member.SquadronId is null)
        return Results.BadRequest(new { error = "That member is not in a squadron." });
    if (input.PriceAuec is < 0)
        return Results.BadRequest(new { error = "Price cannot be negative." });

    var kind = (input.Kind ?? LotKinds.Sell).Trim().ToUpperInvariant();
    if (!LotKinds.IsValid(kind))
        return Results.BadRequest(new { error = "Kind must be WTS, WTB or WTT." });
    if (kind != LotKinds.Sell && input.ForSquadron)
        return Results.BadRequest(new { error = "Only items for sale can be made for a squadron." });
    if (kind == LotKinds.Trade && string.IsNullOrWhiteSpace(input.Wanted))
        return Results.BadRequest(new { error = "Say what you want in exchange." });

    // The item is either a crafted one from the catalogue, or any other item the member names.
    string recipeId, itemName, itemType;
    int? quality = input.Quality;
    Dictionary<string, int>? slotQualities = null;
    if (!string.IsNullOrWhiteSpace(input.RecipeId))
    {
        if (bank.GetRecipe(input.RecipeId) is not { } recipe)
            return Results.BadRequest(new { error = "Unknown recipe." });

        // Quality for each material slot, e.g. from an order placed in the catalogue.
        if (input.SlotQualities is { Count: > 0 })
        {
            slotQualities = new Dictionary<string, int>();
            foreach (var (slotName, slotQuality) in input.SlotQualities)
            {
                var slot = recipe.Slots.FirstOrDefault(s => s.Name == slotName);
                if (slot is null)
                    return Results.BadRequest(new { error = $"Unknown slot: {slotName}." });
                if (slotQuality is < 0 or > 1000)
                    return Results.BadRequest(new { error = "Slot quality must be 0-1000." });
                slotQualities[string.IsNullOrWhiteSpace(slot.DisplayName) ? slot.Name : slot.DisplayName] = slotQuality;
            }
            quality ??= (int)Math.Round(slotQualities.Values.Average());
        }

        if (quality is null)
            return Results.BadRequest(new { error = "Quality is required for crafted items." });
        recipeId = recipe.Id;
        itemName = recipe.Name;
        itemType = recipe.Type;
    }
    else
    {
        var name = input.CustomName?.Trim();
        if (string.IsNullOrEmpty(name) || name.Length < 2 || name.Length > 80)
            return Results.BadRequest(new { error = "Give the item a name (2-80 characters)." });
        if (input.Category is null || !CustomCategories.All.Contains(input.Category))
            return Results.BadRequest(new { error = "Pick a category for the item." });
        if (input.ForSquadron)
            return Results.BadRequest(new { error = "Only crafted items can be made for a squadron." });
        recipeId = "";
        itemName = name;
        itemType = input.Category;
    }

    var notes = string.IsNullOrWhiteSpace(input.Notes) ? null : input.Notes.Trim();
    if (notes is { Length: > 300 })
        return Results.BadRequest(new { error = "Notes can be at most 300 characters." });

    // Squadron-made lots start on the release ladder; everything else is listed publicly.
    var lot = new Lot(
        Guid.NewGuid().ToString("N")[..8],
        recipeId,
        itemName,
        itemType,
        quality,
        input.Quantity,
        input.ForSquadron ? "squadron" : "member",
        input.ForSquadron ? member.SquadronId! : member.Id,
        member.Id,
        input.ForSquadron ? LotStages.Squadron : LotStages.Public,
        input.PriceAuec,
        DateTime.UtcNow,
        null,
        kind,
        kind == LotKinds.Trade ? input.Wanted!.Trim() : null,
        notes,
        slotQualities,
        // A squadron member's WTB for a crafted item waits for their commander to approve or decline support.
        SupportStatus: kind == LotKinds.Buy && recipeId != "" && member.SquadronId is not null
            && Org.FindSquadron(member.SquadronId)?.CommanderMemberId is { } cmdr && cmdr != member.Id
            ? SupportStatuses.Pending
            : null);
    return Results.Created($"/api/lots/{lot.Id}", lots.Add(lot));
});

app.MapDelete("/api/lots/{id}", (string id) =>
    lots.Remove(id) ? Results.NoContent() : Results.NotFound());

// ---- Contracts: requests for crafting materials that members can pick up ----
var contracts = new ContractStore(Path.Combine(app.Environment.ContentRootPath, "App_Data", "contracts.json"));

// Example: /api/contracts?status=Open   (hot ones come first)
app.MapGet("/api/contracts", (string? status) => contracts.List(status));

// Body: { "material": "Agricium", "quantity": 12, "minQuality": 700, "rewardPerUnit": 5000,
//         "postedByMemberId": "m-ash", "hot": true, "notes": "optional" }
app.MapPost("/api/contracts", (NewContract input) =>
{
    if (Org.FindMember(input.PostedByMemberId) is not { } member)
        return Results.BadRequest(new { error = "Unknown member." });
    if (!bank.Resources.Any(r => r.Name == input.Material))
        return Results.BadRequest(new { error = "Unknown material." });
    if (!(input.Quantity > 0) || input.Quantity > 100000)
        return Results.BadRequest(new { error = "Quantity must be more than 0." });
    if (input.MinQuality is < 0 or > 1000)
        return Results.BadRequest(new { error = "Minimum quality must be 0-1000." });
    if (input.RewardPerUnit is < 0)
        return Results.BadRequest(new { error = "Reward cannot be negative." });
    var notes = string.IsNullOrWhiteSpace(input.Notes) ? null : input.Notes.Trim();
    if (notes is { Length: > 300 })
        return Results.BadRequest(new { error = "Notes can be at most 300 characters." });

    var contract = new Contract(
        Guid.NewGuid().ToString("N")[..8],
        input.Material,
        input.Quantity,
        input.MinQuality,
        input.RewardPerUnit,
        member.Id,
        DateTime.UtcNow,
        ContractStatuses.Open,
        null,
        input.Hot,
        notes);
    return Results.Created($"/api/contracts/{contract.Id}", contracts.Add(contract));
});

// Pick up an open contract.
app.MapPost("/api/contracts/{id}/claim", (string id, MemberAction action) =>
{
    if (Org.FindMember(action.MemberId) is not { } member) return Results.BadRequest(new { error = "Unknown member." });
    if (contracts.Get(id) is not { } contract) return Results.NotFound();
    if (contract.Status != ContractStatuses.Open) return Results.BadRequest(new { error = "That contract is not open." });
    if (contract.PostedByMemberId == member.Id) return Results.BadRequest(new { error = "You cannot pick up your own contract." });
    return Results.Ok(contracts.Update(id, c => c with { Status = ContractStatuses.Claimed, ClaimedByMemberId = member.Id }));
});

// Put a picked-up contract back on the board (only the member who picked it up).
app.MapPost("/api/contracts/{id}/release", (string id, MemberAction action) =>
{
    if (contracts.Get(id) is not { } contract) return Results.NotFound();
    if (contract.Status != ContractStatuses.Claimed || contract.ClaimedByMemberId != action.MemberId)
        return Results.BadRequest(new { error = "Only the member who picked it up can put it back." });
    return Results.Ok(contracts.Update(id, c => c with { Status = ContractStatuses.Open, ClaimedByMemberId = null }));
});

// Mark a picked-up contract as delivered (only the member who posted it).
app.MapPost("/api/contracts/{id}/complete", (string id, MemberAction action) =>
{
    if (contracts.Get(id) is not { } contract) return Results.NotFound();
    if (contract.PostedByMemberId != action.MemberId)
        return Results.BadRequest(new { error = "Only the member who posted it can mark it done." });
    if (contract.Status != ContractStatuses.Claimed)
        return Results.BadRequest(new { error = "Only a picked-up contract can be marked done." });
    return Results.Ok(contracts.Update(id, c => c with { Status = ContractStatuses.Done, CompletedAt = DateTime.UtcNow }));
});

// Take an open contract off the board (only the member who posted it).
app.MapDelete("/api/contracts/{id}", (string id, string memberId) =>
{
    if (contracts.Get(id) is not { } contract) return Results.NotFound();
    if (contract.PostedByMemberId != memberId || contract.Status != ContractStatuses.Open)
        return Results.BadRequest(new { error = "Only the poster can cancel, and only while it is still open." });
    return contracts.Remove(id) ? Results.NoContent() : Results.NotFound();
});

// A commander approves or declines support for a squad member's WTB. Body: { "memberId": "m-vance", "approve": true }
// Approving creates contracts for the materials the item is made from, posted for the member who wants it.
app.MapPost("/api/lots/{id}/support", (string id, SupportDecision input) =>
{
    if (lots.Get(id) is not { } lot) return Results.NotFound();
    if (lot.SupportStatus != SupportStatuses.Pending)
        return Results.BadRequest(new { error = "This request is not waiting for a decision." });
    var owner = Org.FindMember(lot.OwnerId);
    var squadron = Org.FindSquadron(owner?.SquadronId);
    if (owner is null || squadron?.CommanderMemberId is null || squadron.CommanderMemberId != input.MemberId)
        return Results.BadRequest(new { error = "Only the squadron commander can decide this." });
    var commander = Org.FindMember(input.MemberId)!;

    if (input.Approve)
    {
        if (bank.GetRecipe(lot.RecipeId) is not { } recipe)
            return Results.BadRequest(new { error = "Cannot find the recipe for this item." });

        // One contract per material and minimum quality, with the quantity for the whole order.
        var needs = new Dictionary<(string Material, int Quality), double>();
        foreach (var slot in recipe.Slots)
        {
            var quality = lot.SlotQualities is not null && lot.SlotQualities.TryGetValue(slot.DisplayName, out var q)
                ? q
                : lot.Quality ?? 0;
            foreach (var cost in slot.Costs)
            {
                var key = (cost.Material, quality);
                needs[key] = needs.GetValueOrDefault(key) + cost.Quantity * lot.Quantity;
            }
        }
        foreach (var ((material, quality), quantity) in needs)
        {
            contracts.Add(new Contract(
                Guid.NewGuid().ToString("N")[..8],
                material,
                Math.Round(quantity, 4),
                quality,
                null,
                owner.Id,
                DateTime.UtcNow,
                ContractStatuses.Open,
                null,
                false,
                $"Squad funded: for {owner.Name}'s WTB of {lot.Quantity}x {lot.ItemName} (approved by {commander.Name})",
                SourceLotId: lot.Id,
                SquadFunded: true));
        }
    }

    return Results.Ok(lots.Update(id, l => l with
    {
        SupportStatus = input.Approve ? SupportStatuses.Approved : SupportStatuses.Declined,
        SupportDecidedBy = input.MemberId,
    }));
});

// ---- Interest, offers, chat and confirmed deliveries on contracts ----
var trades = new TradeStore(Path.Combine(app.Environment.ContentRootPath, "App_Data", "trades.json"));

// Toggle "I'm actively looking for this" on a contract. Body: { "memberId": "m-ash" }
app.MapPost("/api/contracts/{id}/interest", (string id, MemberAction action) =>
{
    if (contracts.Get(id) is not { } contract) return Results.NotFound();
    if (Org.FindMember(action.MemberId) is null) return Results.BadRequest(new { error = "Unknown member." });
    if (contract.PostedByMemberId == action.MemberId)
        return Results.BadRequest(new { error = "You posted this contract." });
    if (contract.Status != ContractStatuses.Open)
        return Results.BadRequest(new { error = "This contract is no longer open." });
    return Results.Ok(contracts.Update(id, c =>
    {
        var list = new List<string>(c.InterestedMemberIds ?? []);
        if (!list.Remove(action.MemberId)) list.Add(action.MemberId);
        return c with { InterestedMemberIds = list };
    }));
});

// Offers on one contract (newest first). Add ?memberId= on /api/submissions for everything a member is part of.
app.MapGet("/api/contracts/{id}/submissions", (string id) => trades.Submissions(id, null));
app.MapGet("/api/submissions", (string? memberId) => trades.Submissions(null, memberId));

// Body: { "supplierMemberId": "m-ash", "quantity": 0.5, "quality": 874, "pricePerUnit": 5000, "message": "optional" }
// Quantity is in SCU. This opens the chat with the requester.
app.MapPost("/api/contracts/{id}/submissions", (string id, NewSubmission input) =>
{
    if (contracts.Get(id) is not { } contract) return Results.NotFound();
    if (Org.FindMember(input.SupplierMemberId) is null) return Results.BadRequest(new { error = "Unknown member." });
    if (contract.PostedByMemberId == input.SupplierMemberId)
        return Results.BadRequest(new { error = "You cannot supply your own contract." });
    if (contract.Status != ContractStatuses.Open)
        return Results.BadRequest(new { error = "This contract is no longer open." });
    if (!(input.Quantity > 0) || input.Quantity > contract.Quantity + 0.0001)
        return Results.BadRequest(new { error = "Offer more than 0 and no more than the contract still needs." });
    if (input.Quality is < 0 or > 1000) return Results.BadRequest(new { error = "Quality must be 0-1000." });
    if (input.PricePerUnit is < 0) return Results.BadRequest(new { error = "Price cannot be negative." });

    var messages = new List<ChatMessage>();
    var text = string.IsNullOrWhiteSpace(input.Message) ? null : input.Message.Trim();
    if (text is { Length: > 500 }) return Results.BadRequest(new { error = "Message can be at most 500 characters." });
    if (text is not null) messages.Add(new ChatMessage(input.SupplierMemberId, text, DateTime.UtcNow));

    var submission = new Submission(
        Guid.NewGuid().ToString("N")[..8],
        contract.Id,
        contract.Material,
        input.Quantity,
        input.Quality,
        input.PricePerUnit ?? contract.RewardPerUnit,
        input.SupplierMemberId,
        contract.PostedByMemberId,
        SubmissionStatuses.Pending,
        messages,
        DateTime.UtcNow,
        null);
    return Results.Created($"/api/submissions/{submission.Id}", trades.Add(submission));
});

// Add a line to the chat. Only the supplier and the requester can write, and only while it is pending.
app.MapPost("/api/submissions/{id}/messages", (string id, NewChatMessage input) =>
{
    if (trades.Get(id) is not { } sub) return Results.NotFound();
    if (input.MemberId != sub.SupplierMemberId && input.MemberId != sub.RequesterMemberId)
        return Results.BadRequest(new { error = "Only the two people involved can chat." });
    if (sub.Status != SubmissionStatuses.Pending)
        return Results.BadRequest(new { error = "This offer is closed." });
    var text = input.Text?.Trim();
    if (string.IsNullOrEmpty(text) || text.Length > 500)
        return Results.BadRequest(new { error = "Message must be 1-500 characters." });
    return Results.Ok(trades.Update(id, s => s with { Messages = [.. s.Messages, new ChatMessage(input.MemberId, text, DateTime.UtcNow)] }));
});

// The requester confirms the in-game hand-over happened. The delivered amount comes off the contract,
// and the contract is done when nothing is left. Body: { "memberId": "...", "quantity": 0.5 (optional, SCU) }
app.MapPost("/api/submissions/{id}/confirm", (string id, ConfirmSubmission input) =>
{
    if (trades.Get(id) is not { } sub) return Results.NotFound();
    if (sub.RequesterMemberId != input.MemberId)
        return Results.BadRequest(new { error = "Only the member who posted the contract can confirm." });
    if (sub.Status != SubmissionStatuses.Pending)
        return Results.BadRequest(new { error = "This offer is already closed." });
    if (contracts.Get(sub.ContractId) is not { } contract || contract.Status != ContractStatuses.Open)
        return Results.BadRequest(new { error = "The contract is no longer open." });

    var received = Math.Min(input.Quantity ?? sub.Quantity, contract.Quantity);
    if (!(received > 0)) return Results.BadRequest(new { error = "Quantity received must be more than 0." });

    var now = DateTime.UtcNow;
    var left = Math.Round(contract.Quantity - received, 4);
    contracts.Update(contract.Id, c => left <= 0.0001
        ? c with { Quantity = 0, Status = ContractStatuses.Done, CompletedAt = now }
        : c with { Quantity = left });
    trades.AddDelivery(new Delivery(
        Guid.NewGuid().ToString("N")[..8], contract.Id, contract.Material, received,
        sub.PricePerUnit, sub.SupplierMemberId, sub.RequesterMemberId, now));
    return Results.Ok(trades.Update(id, s => s with { Quantity = received, Status = SubmissionStatuses.Confirmed, ConfirmedAt = now }));
});

// The requester turns an offer down, or the supplier takes it back.
app.MapPost("/api/submissions/{id}/decline", (string id, MemberAction action) =>
{
    if (trades.Get(id) is not { } sub) return Results.NotFound();
    if (action.MemberId != sub.RequesterMemberId && action.MemberId != sub.SupplierMemberId)
        return Results.BadRequest(new { error = "Only the two people involved can close this." });
    if (sub.Status != SubmissionStatuses.Pending)
        return Results.BadRequest(new { error = "This offer is already closed." });
    var status = action.MemberId == sub.RequesterMemberId ? SubmissionStatuses.Declined : SubmissionStatuses.Cancelled;
    return Results.Ok(trades.Update(id, s => s with { Status = status }));
});

// Confirmed hand-overs, for the charts. Example: /api/deliveries?material=Copper
app.MapGet("/api/deliveries", (string? material) => trades.Deliveries(material));

// ---- Commodity prices from UEX (what terminals pay per SCU), fetched at most once a day ----
// The access token is read from the "Uex:Token" setting (see README), never stored in code.
var uex = new UexPrices(
    new HttpClient { Timeout = TimeSpan.FromSeconds(30) },
    app.Configuration["Uex:Token"],
    Path.Combine(app.Environment.ContentRootPath, "App_Data", "uex-prices.json"));

app.MapGet("/api/prices", async () =>
    await uex.GetAsync() is { } snapshot
        ? Results.Ok(snapshot)
        : Results.Problem("Commodity prices are not available yet. Check the Uex:Token setting and the internet connection.", statusCode: 503));

// Items players are selling on the UEX marketplace (asking prices), fetched at most once a day.
var uexListings = new UexListings(
    new HttpClient { Timeout = TimeSpan.FromSeconds(60) },
    app.Configuration["Uex:Token"],
    Path.Combine(app.Environment.ContentRootPath, "App_Data", "uex-listings.json"));

app.MapGet("/api/market-listings", async () =>
    await uexListings.GetAsync() is { } snapshot
        ? Results.Ok(snapshot)
        : Results.Problem("Marketplace listings are not available yet. Check the Uex:Token setting and the internet connection.", statusCode: 503));

// For checking what UEX really sends back, e.g. /api/uex-sample/marketplace_listings (shows the first few records).
app.MapGet("/api/uex-sample/{resource}", async (string resource) =>
    UexPrices.CanSample(resource) ? Results.Text(await uex.SampleAsync(resource)) : Results.NotFound());

// In-memory list for now. Swap for a database (EF Core) later.
var todos = new List<Todo>
{
    new(1, "Learn C# and .NET 10", false),
    new(2, "Connect React to the API", false),
};
var nextId = 3;

app.MapGet("/api/hello", () => new { message = "Hello from .NET 10" });

app.MapGet("/api/todos", () => todos);

app.MapPost("/api/todos", (NewTodo input) =>
{
    if (string.IsNullOrWhiteSpace(input.Title))
    {
        return Results.BadRequest(new { error = "Title is required." });
    }

    var todo = new Todo(nextId++, input.Title.Trim(), false);
    todos.Add(todo);
    return Results.Created($"/api/todos/{todo.Id}", todo);
});

app.MapPut("/api/todos/{id:int}/toggle", (int id) =>
{
    var index = todos.FindIndex(t => t.Id == id);
    if (index < 0) return Results.NotFound();

    todos[index] = todos[index] with { Done = !todos[index].Done };
    return Results.Ok(todos[index]);
});

app.MapDelete("/api/todos/{id:int}", (int id) =>
    todos.RemoveAll(t => t.Id == id) > 0 ? Results.NoContent() : Results.NotFound());

app.Run();

record StatsRequest(Dictionary<string, int>? Qualities);
record Todo(int Id, string Title, bool Done);
record NewTodo(string Title);
