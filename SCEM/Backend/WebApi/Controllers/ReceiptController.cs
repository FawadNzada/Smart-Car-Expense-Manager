#pragma warning disable CS1591

using System;
using System.Buffers.Binary;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;
using Tesseract;

namespace WebApi.Controllers;

[Authorize(Policy = "NormalUser")]
[ApiController]
[Route("[controller]")]
public class ReceiptController : ControllerBase
{
    private const int MaxImageBytes = 10 * 1024 * 1024;
    private const long MaxPixels = 20_000_000;
    private static readonly SemaphoreSlim OcrGate = new(1, 1);

    private readonly IWebHostEnvironment _environment;
    private readonly ILogger<ReceiptController> _logger;

    public ReceiptController(
        IWebHostEnvironment environment,
        ILogger<ReceiptController> logger)
    {
        _environment = environment;
        _logger = logger;
    }

    public sealed class ReceiptScanForm
    {
        public IFormFile? File { get; set; }
    }

    public record ReceiptScanResult(
        string Text,
        decimal? Amount,
        string? Date,
        string? Merchant,
        string Category,
        int Confidence,
        string[] Warnings
    );

    [HttpPost("scan")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxImageBytes + 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxImageBytes + 1024 * 1024)]
    public async Task<ActionResult<ReceiptScanResult>> Scan(
        [FromForm] ReceiptScanForm form,
        CancellationToken cancellationToken)
    {
        var file = form.File;
        if (file is null || file.Length == 0)
            return BadRequest(new { message = "Select a receipt image." });

        if (file.Length > MaxImageBytes)
            return BadRequest(new { message = "Image must be no larger than 10 MB." });

        await using var memory = new MemoryStream((int)file.Length);
        await file.CopyToAsync(memory, cancellationToken);
        var bytes = memory.ToArray();

        // Check the actual image bytes and dimensions, not the file extension.
        if (!TryReadImageSize(bytes, out var width, out var height))
            return BadRequest(new { message = "Upload a valid JPEG or PNG image." });

        if (width <= 0 || height <= 0 ||
            width > 10000 || height > 10000 ||
            (long)width * height > MaxPixels)
        {
            return BadRequest(new { message = "Image dimensions are too large. Resize the receipt photo." });
        }

        var tessdata = FindTessdata();
        if (tessdata is null)
        {
            return StatusCode(503, new
            {
                message = "OCR German and English language files are missing."
            });
        }

        await OcrGate.WaitAsync(cancellationToken);
        try
        {
            using var engine = new TesseractEngine(tessdata, "deu+eng", EngineMode.LstmOnly);

            Pix image;
            try
            {
                image = Pix.LoadFromMemory(bytes);
            }
            catch (Exception ex) when (ex is IOException or ArgumentException or TesseractException)
            {
                return BadRequest(new { message = "The image could not be decoded." });
            }

            using (image)
            {
                using var page = engine.Process(image, PageSegMode.Auto);
                var text = (page.GetText() ?? "").Trim();
                var confidence = (int)Math.Round(page.GetMeanConfidence() * 100);
                cancellationToken.ThrowIfCancellationRequested();

                if (string.IsNullOrWhiteSpace(text))
                {
                    return UnprocessableEntity(new
                    {
                        message = "No readable text found. Take a clearer, well-lit receipt photo."
                    });
                }

                // Limit the returned text and parsing workload.
                if (text.Length > 20000)
                    text = text.Substring(0, 20000);

                var fields = ExtractFields(text, Math.Clamp(confidence, 0, 100));
                return Ok(fields);
            }
        }
        catch (Exception ex) when (
            ex is TesseractException or DllNotFoundException or
            BadImageFormatException or TypeInitializationException or
            InvalidOperationException)
        {
            _logger.LogError(ex, "Local receipt OCR failed.");
            return StatusCode(503, new
            {
                message = "OCR could not start or process the image. Check Tesseract and its language files."
            });
        }
        finally
        {
            OcrGate.Release();
        }
    }

    private string? FindTessdata()
    {
        var candidates = new[]
        {
            Path.Combine(_environment.ContentRootPath, "tessdata"),
            Path.Combine(_environment.ContentRootPath, "WebApi", "tessdata"),
            Path.Combine(AppContext.BaseDirectory, "tessdata")
        };

        return candidates.FirstOrDefault(path =>
            System.IO.File.Exists(Path.Combine(path, "deu.traineddata")) &&
            System.IO.File.Exists(Path.Combine(path, "eng.traineddata")));
    }

    // Extract suggestions only; the user must review them before saving.
    internal static ReceiptScanResult ExtractFields(string text, int confidence)
    {
        var lines = text.Split(new[] { '\r', '\n' },
            StringSplitOptions.RemoveEmptyEntries)
            .Select(line => line.Trim())
            .Where(line => line.Length > 0)
            .ToArray();

        var amount = FindAmount(lines);
        var date = FindDate(lines);
        var merchant = FindMerchant(lines);
        var category = SuggestCategory(text);
        var warnings = new List<string>();

        if (amount is null) warnings.Add("The receipt total could not be identified unambiguously.");
        if (date is null) warnings.Add("The receipt date could not be identified unambiguously.");
        if (merchant is null) warnings.Add("The merchant could not be identified.");
        if (confidence < 70) warnings.Add("OCR confidence is low. Check the image and the extracted details.");

        return new ReceiptScanResult(text, amount, date, merchant, category, confidence, warnings.ToArray());
    }

    private static readonly Regex MoneyRegex = new(
        @"(?<![\d.,-])(?:\d{1,3}(?:[., ]\d{3})+|\d+)[,.]\d{2}(?![\d.,])");

    private static decimal? ParseAmount(string value)
    {
        value = value.Replace(" ", "");
        var separator = Math.Max(value.LastIndexOf(','), value.LastIndexOf('.'));
        if (separator <= 0) return null;
        var normalized = value[..separator].Replace(",", "").Replace(".", "") +
                         "." + value[(separator + 1)..];

        if (decimal.TryParse(normalized, NumberStyles.AllowDecimalPoint,
            CultureInfo.InvariantCulture, out var amount) &&
            amount > 0 && amount <= 1_000_000m)
            return amount;
        return null;
    }

    private static decimal? FindAmount(string[] lines)
    {
        var candidates = new List<(int Rank, decimal Amount)>();

        for (var i = 0; i < lines.Length; i++)
        {
            var line = lines[i];
            if (Regex.IsMatch(line, @"\b(subtotal|zwischensumme|netto|net|mwst|ust|vat|tax|wechselgeld|change|rückgeld|rabatt|discount)\b",
                RegexOptions.IgnoreCase))
                continue;

            var rank = Regex.IsMatch(line,
                @"\b(gesamtbetrag|endbetrag|endsumme|zahlbetrag|zu zahlen|grand total|amount due|total due)\b",
                RegexOptions.IgnoreCase) ? 3 :
                Regex.IsMatch(line, @"\b(gesamt|summe|total|betrag)\b",
                    RegexOptions.IgnoreCase) ? 2 :
                Regex.IsMatch(line, @"\b(brutto|gross)\b",
                    RegexOptions.IgnoreCase) ? 1 : 0;

            if (rank == 0) continue;

            var matches = MoneyRegex.Matches(line);
            decimal? amount = matches.Count > 0
                ? ParseAmount(matches[matches.Count - 1].Value)
                : null;

            // Some receipts print the total on the following line.
            if (amount is null && i + 1 < lines.Length &&
                Regex.IsMatch(lines[i + 1], @"^\s*(EUR|€)?\s*[\d., ]+[,.]\d{2}\s*(EUR|€)?\s*$",
                    RegexOptions.IgnoreCase))
            {
                var next = MoneyRegex.Match(lines[i + 1]);
                if (next.Success) amount = ParseAmount(next.Value);
            }

            if (amount.HasValue) candidates.Add((rank, amount.Value));
        }

        if (candidates.Count == 0) return null;
        var best = candidates.Max(candidate => candidate.Rank);
        var values = candidates.Where(candidate => candidate.Rank == best)
            .Select(candidate => candidate.Amount).Distinct().ToArray();
        return values.Length == 1 ? values[0] : null;
    }

    private static readonly Regex DateRegex = new(
        @"(?<!\d)(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2}))(?!\d)");

    private static string? FindDate(string[] lines)
    {
        var preferred = new HashSet<DateOnly>();
        var all = new HashSet<DateOnly>();

        foreach (var line in lines)
        {
            foreach (Match match in DateRegex.Matches(line))
            {
                var value = match.Value;
                var formats = new[]
                {
                    "yyyy-M-d", "yyyy-MM-dd",
                    "d.M.yyyy", "dd.MM.yyyy", "d/M/yyyy", "dd/MM/yyyy",
                    "d-M-yyyy", "dd-MM-yyyy", "d.M.yy", "dd.MM.yy",
                    "d/M/yy", "dd/MM/yy", "d-M-yy", "dd-MM-yy"
                };

                if (!DateOnly.TryParseExact(value, formats, CultureInfo.InvariantCulture,
                        DateTimeStyles.None, out var date) ||
                    date.Year < 1990 || date > DateOnly.FromDateTime(DateTime.Today))
                    continue;

                all.Add(date);
                if (Regex.IsMatch(line, @"\b(datum|date|belegdatum|kaufdatum|rechnungsdatum)\b",
                    RegexOptions.IgnoreCase))
                    preferred.Add(date);
            }
        }

        var candidates = preferred.Count > 0 ? preferred : all;
        return candidates.Count == 1
            ? candidates.First().ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : null;
    }

    private static string? FindMerchant(string[] lines)
    {
        foreach (var line in lines.Take(10))
        {
            var match = Regex.Match(line,
                @"^(?:händler|haendler|handler|merchant|firma|store)\s*[:\-]\s*(.+)$",
                RegexOptions.IgnoreCase);
            if (match.Success && match.Groups[1].Value.Any(char.IsLetter))
            {
                var value = match.Groups[1].Value.Trim();
                if (value.Length <= 120) return value;
            }
        }

        // Prefer a plausible business-name line at the top of the receipt.
        var candidate = lines.Take(8).FirstOrDefault(line =>
            line.Length >= 3 && line.Length <= 120 &&
            line.Count(char.IsLetter) >= 3 &&
            !Regex.IsMatch(line,
                @"\b(kassenbon|testbeleg|beleg|rechnung|receipt|quittung|datum|date|tel|telefon|uid|ust|mwst|straße|strasse|street|www|http)\b",
                RegexOptions.IgnoreCase) &&
            !DateRegex.IsMatch(line) &&
            !Regex.IsMatch(line, @"\b\d{4,5}\b") &&
            !MoneyRegex.IsMatch(line));

        return candidate;
    }

    private static string SuggestCategory(string text)
    {
        if (Regex.IsMatch(text,
            @"\b(diesel|benzin|super|e10|e5|kraftstoff|fuel|petrol|gasoline|tankstelle|adblue)\b",
            RegexOptions.IgnoreCase))
            return "Fuel";

        if (Regex.IsMatch(text,
            @"\b(parken|parkgebühr|parkgarage|parkhaus|parkplatz|parking)\b",
            RegexOptions.IgnoreCase))
            return "Parking";

        if (Regex.IsMatch(text,
            @"\b(wartung|werkstatt|reparatur|ölwechsel|reifen|maintenance|repair|service)\b",
            RegexOptions.IgnoreCase))
            return "Maintenance";

        return "Other";
    }

    // Read PNG IHDR or a JPEG start-of-frame before native image decoding.
    internal static bool TryReadImageSize(byte[] bytes, out int width, out int height)
    {
        width = 0;
        height = 0;

        if (bytes.Length >= 24 &&
            bytes.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }) &&
            bytes.AsSpan(12, 4).SequenceEqual(new byte[] { 73, 72, 68, 82 }))
        {
            width = BinaryPrimitives.ReadInt32BigEndian(bytes.AsSpan(16, 4));
            height = BinaryPrimitives.ReadInt32BigEndian(bytes.AsSpan(20, 4));
            return width > 0 && height > 0;
        }

        if (bytes.Length < 4 || bytes[0] != 0xff || bytes[1] != 0xd8)
            return false;

        var position = 2;
        while (position + 3 < bytes.Length)
        {
            if (bytes[position++] != 0xff) return false;
            while (position < bytes.Length && bytes[position] == 0xff) position++;
            if (position >= bytes.Length) return false;
            var marker = bytes[position++];

            if (marker == 0xda || marker == 0xd9) return false;
            if (marker == 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
            if (position + 2 > bytes.Length) return false;

            var length = BinaryPrimitives.ReadUInt16BigEndian(bytes.AsSpan(position, 2));
            if (length < 2 || position + length > bytes.Length) return false;

            var isFrame = marker is 0xc0 or 0xc1 or 0xc2 or 0xc3 or
                0xc5 or 0xc6 or 0xc7 or 0xc9 or 0xca or 0xcb or
                0xcd or 0xce or 0xcf;

            if (isFrame)
            {
                if (length < 8) return false;
                height = BinaryPrimitives.ReadUInt16BigEndian(bytes.AsSpan(position + 3, 2));
                width = BinaryPrimitives.ReadUInt16BigEndian(bytes.AsSpan(position + 5, 2));
                return width > 0 && height > 0;
            }

            position += length;
        }

        return false;
    }
}
