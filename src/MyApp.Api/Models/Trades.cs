using System.Text.Json;

namespace MyApp.Api.Models;

/// <summary>One line in the chat a supplier and requester use to organise a hand-over.</summary>
public record ChatMessage(string MemberId, string Text, DateTime At);

/// <summary>
/// A supplier's offer against a contract. The two of them talk in Messages to agree where to meet and
/// how much to pay. Once the in-game hand-over is done the requester confirms it, which counts the
/// delivery and takes that amount off the contract. Quantity is in SCU.
/// </summary>
public record Submission(
    string Id,
    string ContractId,
    string Material,
    double Quantity,
    int? Quality,
    int? PricePerUnit,
    string SupplierMemberId,
    string RequesterMemberId,
    string Status,
    List<ChatMessage> Messages,
    DateTime CreatedAt,
    DateTime? ConfirmedAt);

/// <summary>A confirmed hand-over. These feed the "contributed" and "average payment" charts.</summary>
public record Delivery(
    string Id,
    string ContractId,
    string Material,
    double Quantity,
    int? PricePerUnit,
    string SupplierMemberId,
    string RequesterMemberId,
    DateTime CompletedAt);

public record NewSubmission(string SupplierMemberId, double Quantity, int? Quality, int? PricePerUnit, string? Message);
public record NewChatMessage(string MemberId, string Text);
/// <summary>The requester confirms; Quantity (SCU) is what was really received, or null for what was offered.</summary>
public record ConfirmSubmission(string MemberId, double? Quantity);

public static class SubmissionStatuses
{
    public const string Pending = "Pending";
    public const string Confirmed = "Confirmed";
    public const string Declined = "Declined";
    public const string Cancelled = "Cancelled";
}

/// <summary>Keeps submissions and deliveries in memory and saves them to one JSON file.</summary>
public class TradeStore
{
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    record Saved(List<Submission> Submissions, List<Delivery> Deliveries);

    readonly string _path;
    readonly object _lock = new();
    readonly List<Submission> _submissions;
    readonly List<Delivery> _deliveries;

    public TradeStore(string path)
    {
        _path = path;
        var saved = File.Exists(path) ? JsonSerializer.Deserialize<Saved>(File.ReadAllText(path), Json) : null;
        _submissions = saved?.Submissions ?? [];
        _deliveries = saved?.Deliveries ?? [];
    }

    public List<Submission> Submissions(string? contractId, string? memberId)
    {
        lock (_lock)
        {
            return _submissions
                .Where(s => contractId is null || s.ContractId == contractId)
                .Where(s => memberId is null || s.SupplierMemberId == memberId || s.RequesterMemberId == memberId)
                .OrderByDescending(s => s.CreatedAt)
                .ToList();
        }
    }

    public Submission? Get(string id)
    {
        lock (_lock) return _submissions.FirstOrDefault(s => s.Id == id);
    }

    public Submission Add(Submission submission)
    {
        lock (_lock)
        {
            _submissions.Add(submission);
            Save();
            return submission;
        }
    }

    public Submission? Update(string id, Func<Submission, Submission> change)
    {
        lock (_lock)
        {
            var i = _submissions.FindIndex(s => s.Id == id);
            if (i < 0) return null;
            _submissions[i] = change(_submissions[i]);
            Save();
            return _submissions[i];
        }
    }

    public List<Delivery> Deliveries(string? material)
    {
        lock (_lock)
        {
            return _deliveries
                .Where(d => material is null || d.Material == material)
                .OrderBy(d => d.CompletedAt)
                .ToList();
        }
    }

    public void AddDelivery(Delivery delivery)
    {
        lock (_lock)
        {
            _deliveries.Add(delivery);
            Save();
        }
    }

    void Save()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(_path)!);
        File.WriteAllText(_path, JsonSerializer.Serialize(new Saved(_submissions, _deliveries), Json));
    }
}
