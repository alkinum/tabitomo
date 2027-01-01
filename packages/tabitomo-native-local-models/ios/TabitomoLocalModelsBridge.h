#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface TabitomoLocalModelsBridge : NSObject

+ (BOOL)isAvailable;

/// Loads the model with the options of the next recording, so that it is not loaded twice.
+ (BOOL)validateModel:(NSString *)modelId
             rootPath:(NSString *)rootPath
             language:(NSString *)language
                 task:(NSString *)task
               useITN:(BOOL)useITN
                error:(NSError **)error;

+ (nullable NSString *)transcribeFloat32PCM:(NSData *)pcmData
                                  sampleRate:(NSInteger)sampleRate
                                     modelId:(NSString *)modelId
                                    rootPath:(NSString *)rootPath
                                    language:(NSString *)language
                                        task:(NSString *)task
                                       useITN:(BOOL)useITN
                                       error:(NSError **)error;

+ (nullable NSArray<NSDictionary<NSString *, id> *> *)recognizeTextAtPath:(NSString *)imagePath
                                                                   modelId:(NSString *)modelId
                                                                  rootPath:(NSString *)rootPath
                                                                     error:(NSError **)error;

+ (void)unloadModel:(NSString *)modelId rootPath:(NSString *)rootPath;

/// Waits for running work, then frees the memory of every model.
+ (void)unloadAllModels;

@end

NS_ASSUME_NONNULL_END
