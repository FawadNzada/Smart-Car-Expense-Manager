#pragma warning disable CS1591

using System;
using System.Linq;
using System.Security.Claims;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

using Persistence;

namespace WebApi.Controllers;

[Authorize(Policy = "NormalUser")]
[ApiController]
[Route("[controller]")]
public class ProfileController : ControllerBase
{
    private readonly ApplicationDbContext _db;

    private const int MaxImageBytes = 1024 * 1024;

    public ProfileController(ApplicationDbContext db)
    {
        _db = db;
    }

    // =========================================
    // DTOs
    // =========================================

    public record ProfileDto(
        int Id,
        string FirstName,
        string LastName,
        string Email,
        string? Phone,
        string? ProfileImage,
        DateTime CreatedAt
    );

    public record UpdateProfileDto(
        string FirstName,
        string LastName,
        string? Phone,
        string? ProfileImage
    );

    // =========================================
    // KEYCLOAK USER
    // =========================================

    private string? GetKeycloakId()
    {
        return User.FindFirst("sub")?.Value
            ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
    }

    private async Task<Core.Entities.User?> FindCurrentUserAsync()
    {
        var keycloakId = GetKeycloakId();

        if (string.IsNullOrWhiteSpace(keycloakId))
        {
            return null;
        }

        var username = $"keycloak:{keycloakId}";

        return await _db.Set<Core.Entities.User>()
            .FirstOrDefaultAsync(u => u.Username == username);
    }

    // =========================================
    // ENTITY -> DTO
    // =========================================

    private static ProfileDto ToDto(Core.Entities.User user)
    {
        return new ProfileDto(
            user.Id,
            user.FirstName,
            user.LastName,
            user.Email,
            user.Phone,
            user.ProfileImage,
            user.CreatedAt
        );
    }

    // =========================================
    // PHONE VALIDATION
    // =========================================

    private static bool IsValidPhone(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone))
        {
            return true;
        }

        phone = phone.Trim();

        if (phone.Length > 40)
        {
            return false;
        }

        if (!Regex.IsMatch(phone, @"^\+?[0-9 ()/.\-]+$"))
        {
            return false;
        }

        var digitCount = phone.Count(
            c => c >= '0' && c <= '9'
        );

        return digitCount >= 3 && digitCount <= 15;
    }

    // =========================================
    // PROFILE IMAGE VALIDATION
    // =========================================

    private static bool IsValidProfileImage(string? image)
    {
        if (string.IsNullOrWhiteSpace(image))
        {
            return true;
        }

        if (image.Length > 1500000)
        {
            return false;
        }

        var separator = image.IndexOf(',');

        if (separator <= 0)
        {
            return false;
        }

        var header = image[..separator];
        var base64 = image[(separator + 1)..];

        if (header != "data:image/jpeg;base64"
            && header != "data:image/png;base64"
            && header != "data:image/webp;base64")
        {
            return false;
        }

        byte[] imageBytes;

        try
        {
            imageBytes = Convert.FromBase64String(base64);
        }
        catch (FormatException)
        {
            return false;
        }

        if (imageBytes.Length == 0
            || imageBytes.Length > MaxImageBytes)
        {
            return false;
        }

        // JPEG file signature
        if (header == "data:image/jpeg;base64")
        {
            return imageBytes.Length >= 4
                && imageBytes[0] == 0xFF
                && imageBytes[1] == 0xD8
                && imageBytes[2] == 0xFF;
        }

        // PNG file signature
        if (header == "data:image/png;base64")
        {
            byte[] pngSignature =
            {
                0x89, 0x50, 0x4E, 0x47,
                0x0D, 0x0A, 0x1A, 0x0A
            };

            return imageBytes.Length >= 8
                && imageBytes.Take(8)
                    .SequenceEqual(pngSignature);
        }

        // WebP file signature
        if (header == "data:image/webp;base64")
        {
            return imageBytes.Length >= 12
                && imageBytes[0] == 0x52
                && imageBytes[1] == 0x49
                && imageBytes[2] == 0x46
                && imageBytes[3] == 0x46
                && imageBytes[8] == 0x57
                && imageBytes[9] == 0x45
                && imageBytes[10] == 0x42
                && imageBytes[11] == 0x50;
        }

        return false;
    }

    // =========================================
    // GET /Profile
    // =========================================

    [HttpGet]
    public async Task<ActionResult<ProfileDto>> GetProfile()
    {
        var keycloakId = GetKeycloakId();

        if (string.IsNullOrWhiteSpace(keycloakId))
        {
            return Unauthorized();
        }

        var currentUser = await FindCurrentUserAsync();

        if (currentUser is null)
        {
            var email =
                User.FindFirst("email")?.Value
                ?? User.FindFirst(ClaimTypes.Email)?.Value;

            if (string.IsNullOrWhiteSpace(email))
            {
                return BadRequest("Email is missing.");
            }

            var emailExists = await _db.Set<Core.Entities.User>()
                .AnyAsync(u => u.Email.ToLower() == email.ToLower());

            if (emailExists)
            {
                return Conflict("Email already exists.");
            }

            currentUser = new Core.Entities.User
            {
                Username = $"keycloak:{keycloakId}",

                FirstName =
                    User.FindFirst("given_name")?.Value
                    ?? User.FindFirst(ClaimTypes.GivenName)?.Value
                    ?? "User",

                LastName =
                    User.FindFirst("family_name")?.Value
                    ?? User.FindFirst(ClaimTypes.Surname)?.Value
                    ?? "Unknown",

                Email = email,
                CreatedAt = DateTime.UtcNow
            };

            _db.Set<Core.Entities.User>().Add(currentUser);

            await _db.SaveChangesAsync();
        }

        return Ok(ToDto(currentUser));
    }

    // =========================================
    // PUT /Profile
    // =========================================

    [HttpPut]
    public async Task<ActionResult<ProfileDto>> UpdateProfile(
        [FromBody] UpdateProfileDto input)
    {
        var currentUser = await FindCurrentUserAsync();

        if (currentUser is null)
        {
            return NotFound("User profile not found.");
        }

        // =====================================
        // VALIDATION
        // =====================================

        if (string.IsNullOrWhiteSpace(input.FirstName))
        {
            return BadRequest("First name is required.");
        }

        if (string.IsNullOrWhiteSpace(input.LastName))
        {
            return BadRequest("Last name is required.");
        }

        if (input.FirstName.Trim().Length > 256)
        {
            return BadRequest("First name is too long.");
        }

        if (input.LastName.Trim().Length > 256)
        {
            return BadRequest("Last name is too long.");
        }

        if (!IsValidPhone(input.Phone))
        {
            return BadRequest("Invalid phone number.");
        }

        if (!IsValidProfileImage(input.ProfileImage))
        {
            return BadRequest(
                "Invalid profile image. Only JPEG, PNG and WebP up to 1 MB are allowed."
            );
        }

        // =====================================
        // UPDATE PROFILE
        // =====================================

        currentUser.FirstName = input.FirstName.Trim();

        currentUser.LastName = input.LastName.Trim();

        currentUser.Phone =
            string.IsNullOrWhiteSpace(input.Phone)
                ? null
                : input.Phone.Trim();

        currentUser.ProfileImage =
            string.IsNullOrWhiteSpace(input.ProfileImage)
                ? null
                : input.ProfileImage;

        await _db.SaveChangesAsync();

        return Ok(ToDto(currentUser));
    }
}